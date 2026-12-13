import bcrypt from "bcryptjs";
import { z } from "zod";
import { tx } from "@/lib/db";
import { HttpError, readJson, route } from "@/lib/http";

const Body = z.object({
  email: z.string().trim().toLowerCase().email().max(100),
  code: z.string().trim().regex(/^\d{6}$/),
  password: z.string().min(8).max(200),
});

const MAX_ATTEMPTS = 5;

/** Checks the emailed code and sets the new password. The app then signs in with /api/auth/login. */
export const POST = route(async (req) => {
  const { email, code, password } = Body.parse(await readJson(req));

  // Returns instead of throwing on a wrong code, so the attempt count still commits.
  const ok = await tx(async (conn) => {
    const [row] =
      (
        await conn.execute(
          `SELECT ID, RESET_CODE_HASH, RESET_ATTEMPTS
             FROM SOS_USER
            WHERE LOWER(LOGIN) = :email AND IS_ACTIVE = 1 AND RESET_EXPIRES_AT > SYSTIMESTAMP
              FOR UPDATE`,
          { email },
        )
      ).rows ?? [];
    if (!row?.RESET_CODE_HASH || row.RESET_ATTEMPTS >= MAX_ATTEMPTS) return false;

    if (!(await bcrypt.compare(code, row.RESET_CODE_HASH))) {
      await conn.execute(`UPDATE SOS_USER SET RESET_ATTEMPTS = RESET_ATTEMPTS + 1 WHERE ID = :id`, { id: row.ID });
      return false;
    }

    await conn.execute(
      `UPDATE SOS_USER
          SET PASSWORD_HASH = :hash, RESET_CODE_HASH = NULL, RESET_EXPIRES_AT = NULL, RESET_ATTEMPTS = 0
        WHERE ID = :id`,
      { hash: await bcrypt.hash(password, 10), id: row.ID },
    );
    return true;
  });

  if (!ok) throw new HttpError(400, "Код буруу эсвэл хугацаа нь дууссан байна");
  return Response.json({ ok: true });
});
