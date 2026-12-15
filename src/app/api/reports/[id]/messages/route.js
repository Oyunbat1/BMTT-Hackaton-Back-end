import { after } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { tx, withConn } from "@/lib/db";
import { HttpError, readJson, route } from "@/lib/http";
import { notifyChat } from "@/lib/push";
import { canAct, loadReport, parseId } from "@/lib/reports";

/** Chat between the student and the staff of the level currently handling it. */
export const GET = route(async (req, { params }) => {
  const user = await requireUser(req);
  const id = parseId((await params).id);

  // The other side's "typing" ping, if it is under 5 seconds old (see ../typing/route.js).
  const otherTypingAt = user.role === "student" ? "STAFF_TYPING_AT" : "STUDENT_TYPING_AT";

  const { rows, typing } = await withConn(async (conn) => {
    await loadReport(conn, user, id); // visibility check
    const res = await conn.execute(
      `SELECT ID, SENDER_ID, SENDER_ROLE, BODY, REACTION, CREATED_AT FROM SOS_MESSAGE WHERE REPORT_ID = :id ORDER BY ID`,
      { id },
    );
    const t = await conn.execute(
      `SELECT CASE WHEN ${otherTypingAt} > SYSTIMESTAMP - INTERVAL '5' SECOND THEN 1 ELSE 0 END AS T
         FROM SOS_REPORT WHERE ID = :id`,
      { id },
    );
    return { rows: res.rows ?? [], typing: t.rows?.[0]?.T === 1 };
  });

  return Response.json({
    messages: rows.map((m) => ({
      id: m.ID,
      senderRole: m.SENDER_ROLE, // no names: keeps anonymous students anonymous
      isMine: m.SENDER_ID === user.id,
      body: m.BODY,
      reaction: m.REACTION,
      createdAt: m.CREATED_AT,
    })),
    typing,
  });
});

// SOS_MESSAGE.BODY is VARCHAR2, which Oracle caps at 4000 BYTES (Cyrillic = 2, emoji = 4).
const Body = z.object({
  body: z
    .string()
    .trim()
    .min(1)
    .refine((s) => Buffer.byteLength(s, "utf8") <= 4000, "Мессеж хэт урт байна"),
});

export const POST = route(async (req, { params }) => {
  const user = await requireUser(req);
  const id = parseId((await params).id);
  const { body } = Body.parse(await readJson(req));

  const report = await tx(async (conn) => {
    const report = await loadReport(conn, user, id);
    if (report.STATUS === "CLOSED") throw new HttpError(409, "Хаагдсан мэдэгдэл");
    if (user.role !== "student" && !canAct(user, report)) {
      throw new HttpError(403, "Энэ мэдэгдэл одоо өөр түвшинд байна");
    }
    await conn.execute(
      `INSERT INTO SOS_MESSAGE (REPORT_ID, SENDER_ID, SENDER_ROLE, BODY) VALUES (:id, :sender, :role, :body)`,
      { id, sender: user.id, role: user.role, body },
    );
    // Sent, so no longer typing: the other side's indicator goes away with the new message.
    const ownTypingAt = user.role === "student" ? "STUDENT_TYPING_AT" : "STAFF_TYPING_AT";
    await conn.execute(`UPDATE SOS_REPORT SET UPDATED_AT = SYSTIMESTAMP, ${ownTypingAt} = NULL WHERE ID = :id`, {
      id,
    });
    return report;
  });

  // Push after the response, so the sender never waits on Firebase.
  after(() =>
    notifyChat({
      fromStudent: user.role === "student",
      studentId: report.STUDENT_ID,
      level: report.CURRENT_LEVEL,
      schoolId: report.SCHOOL_ID,
      reportId: id,
      refCode: report.REF_CODE,
    }),
  );

  return Response.json({ ok: true }, { status: 201 });
});
