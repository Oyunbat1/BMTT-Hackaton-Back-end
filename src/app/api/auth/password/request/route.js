import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { tx } from "@/lib/db";
import { UNKNOWN_EMAIL } from "@/lib/auth";
import { HttpError, readJson, route } from "@/lib/http";
import { sendMail } from "@/lib/mail";

const Body = z.object({ email: z.string().trim().toLowerCase().email().max(100) });

// School staff who get the "school" role on first sign-in, matched on their ESIS position name.
// ponytail: name match; teachers, BEG and ministry accounts are created by the DBA until their mapping exists.
const SCHOOL_STAFF = /захирал|сургалтын менежер|нийгмийн ажилтан|сэтгэл зүйч/i;

const SENT = { ok: true, message: "Код илгээгдлээ. И-мэйлээ шалгана уу." };

/** Emails a 6-digit code for setting a password: first sign-in and "forgot password" are the same flow. */
export const POST = route(async (req) => {
  const { email } = Body.parse(await readJson(req));
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const codeHash = await bcrypt.hash(code, 10);

  const send = await tx(async (conn) => {
    const rows = async (sql, binds) => (await conn.execute(sql, binds)).rows ?? [];

    let [user] = await rows(`SELECT ID FROM SOS_USER WHERE LOWER(LOGIN) = :email AND IS_ACTIVE = 1`, { email });

    if (!user) {
      // Not in SOS yet: create school staff from the ESIS employee registry, for schools SOS knows.
      const staff = await rows(
        `SELECT e.PERSON_ID, e.POSITION_NAME, s.ID SCHOOL_ID, m.PERSON_NAME
           FROM REF_MOES_EMAIL m
           JOIN REF_EMPLOYEE e ON e.PERSON_ID = m.PERSON_ID
           JOIN SOS_SCHOOL s ON s.ORGANIZATION_ID = e.ORGANIZATION_ID
          WHERE LOWER(m.EMAIL) = :email
            AND NOT EXISTS (SELECT 1 FROM SOS_USER u WHERE u.PERSON_ID = e.PERSON_ID)`,
        { email },
      );
      const pitchSchool = Number(process.env.PITCH_SCHOOL_ID);
      const hit = !pitchSchool && staff.find((r) => SCHOOL_STAFF.test(r.POSITION_NAME ?? ""));
      if (hit) {
        // '!' is never a valid bcrypt hash, so the account can't sign in until a password is set.
        await conn.execute(
          `INSERT INTO SOS_USER (LOGIN, PASSWORD_HASH, ROLE, FULL_NAME, SCHOOL_ID, PERSON_ID)
           VALUES (:email, '!', 'school', :name, :schoolId, :personId)`,
          { email, name: hit.PERSON_NAME || email, schoolId: hit.SCHOOL_ID, personId: hit.PERSON_ID },
        );
      } else {
        // Pitch mode (PITCH_SCHOOL_ID set): every new @moes.edu.mn address becomes a student of
        // that one demo school, so whatever co-workers send lands with that school's staff.
        if (!pitchSchool || !email.endsWith("@moes.edu.mn")) return null;
        const [named] = await rows(`SELECT PERSON_NAME FROM REF_MOES_EMAIL WHERE LOWER(EMAIL) = :email`, { email });
        await conn.execute(
          `INSERT INTO SOS_USER (LOGIN, PASSWORD_HASH, ROLE, FULL_NAME, SCHOOL_ID)
           VALUES (:email, '!', 'student', :name, :schoolId)`,
          { email, name: named?.PERSON_NAME || email.split("@")[0], schoolId: pitchSchool },
        );
      }
      [user] = await rows(`SELECT ID FROM SOS_USER WHERE LOWER(LOGIN) = :email`, { email });
    }

    // At most one new code a minute per account; a code lives 15 minutes.
    const res = await conn.execute(
      `UPDATE SOS_USER
          SET RESET_CODE_HASH = :codeHash, RESET_EXPIRES_AT = SYSTIMESTAMP + INTERVAL '15' MINUTE, RESET_ATTEMPTS = 0
        WHERE ID = :id
          AND (RESET_EXPIRES_AT IS NULL OR RESET_EXPIRES_AT < SYSTIMESTAMP + INTERVAL '14' MINUTE)`,
      { codeHash, id: user.ID },
    );
    return res.rowsAffected === 1;
  });

  if (send === null) throw new HttpError(404, UNKNOWN_EMAIL);
  if (send) {
    try {
      await sendMail({
        to: email,
        subject: `HeyBro! баталгаажуулах код: ${code}`,
        text: `Сайн байна уу,\n\nHeyBro! апп-д нууц үг тохируулах код: ${code}\n\nКод 15 минут хүчинтэй. Та хүсээгүй бол энэ захидлыг устгана уу.`,
      });
    } catch (err) {
      console.error(err);
      throw new HttpError(502, "И-мэйл илгээж чадсангүй. Түр хүлээгээд дахин оролдоно уу.");
    }
  }
  return Response.json(SENT);
});
