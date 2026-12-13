import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { route } from "@/lib/http";

/** Token check, plus the account details the Settings "Миний бүртгэл" sheet shows. */
export const GET = route(async (req) => {
  const user = await requireUser(req);
  const [profile] = await query(
    `SELECT u.LOGIN "login", s.NAME "school", c.NAME "className", b.NAME "beg"
       FROM SOS_USER u
       LEFT JOIN SOS_SCHOOL s ON s.ID = u.SCHOOL_ID
       LEFT JOIN SOS_CLASS c ON c.ID = u.CLASS_ID
       LEFT JOIN SOS_BEG b ON b.ID = NVL(u.BEG_ID, s.BEG_ID)
      WHERE u.ID = :id`,
    { id: user.id },
  );
  return Response.json({ user, profile: profile ?? null });
});
