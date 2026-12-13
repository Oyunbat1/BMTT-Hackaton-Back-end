import bcrypt from "bcryptjs";
import { z } from "zod";
import { query } from "@/lib/db";
import { HttpError, readJson, route } from "@/lib/http";
import { ROLES, signToken, UNKNOWN_EMAIL } from "@/lib/auth";

const Body = z.object({
  login: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(200),
});

export const POST = route(async (req) => {
  const { login, password } = Body.parse(await readJson(req));

  const [row] = await query(
    `SELECT ID, ROLE, FULL_NAME, SCHOOL_ID, BEG_ID, PASSWORD_HASH
       FROM SOS_USER
      WHERE LOWER(LOGIN) = LOWER(:login) AND IS_ACTIVE = 1`,
    { login },
  );

  if (!row || !ROLES.includes(row.ROLE)) throw new HttpError(404, UNKNOWN_EMAIL);
  // '!' = account made from the registry whose owner has not set a password yet.
  if (row.PASSWORD_HASH === "!") throw new HttpError(401, "Нууц үг тохируулаагүй байна. «Нууц үг мартсан» дээр дарна уу.");
  if (!(await bcrypt.compare(password, row.PASSWORD_HASH))) throw new HttpError(401, "Нууц үг буруу байна");

  const user = {
    id: row.ID,
    role: row.ROLE,
    name: row.FULL_NAME,
    schoolId: row.SCHOOL_ID,
    begId: row.BEG_ID,
  };
  return Response.json({ token: await signToken(user), user });
});
