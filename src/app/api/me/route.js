import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { query, tx } from "@/lib/db";
import { readJson, route } from "@/lib/http";

/**
 * Token check, plus the account details the Settings "Миний бүртгэл" sheet shows.
 * avatarAt (epoch ms, null = no photo) is the app's cache key for /api/me/avatar.
 */
export const GET = route(async (req) => {
  const user = await requireUser(req);
  const [profile] = await query(
    `SELECT u.LOGIN "login", u.PHONE "phone", u.CONTACT_EMAIL "contactEmail",
            s.NAME "school", c.NAME "className", b.NAME "beg",
            ROUND((CAST(SYS_EXTRACT_UTC(u.AVATAR_AT) AS DATE) - DATE '1970-01-01') * 86400000) "avatarAt"
       FROM SOS_USER u
       LEFT JOIN SOS_SCHOOL s ON s.ID = u.SCHOOL_ID
       LEFT JOIN SOS_CLASS c ON c.ID = u.CLASS_ID
       LEFT JOIN SOS_BEG b ON b.ID = NVL(u.BEG_ID, s.BEG_ID)
      WHERE u.ID = :id`,
    { id: user.id },
  );
  return Response.json({ user, profile: profile ?? null });
});

// "" clears the field. Name, class and school come from the school registry and stay read-only.
const Body = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^(\+?\d{8,15})?$/, "Утасны дугаараа зөв оруулна уу")
    .optional(),
  contactEmail: z.union([z.literal(""), z.string().trim().max(100).email("И-мэйл хаягаа зөв оруулна уу")]).optional(),
});

/** The signed-in user changes their own phone number and contact email. */
export const PATCH = route(async (req) => {
  const user = await requireUser(req);
  const body = Body.parse(await readJson(req));
  await tx((conn) =>
    conn.execute(
      `UPDATE SOS_USER
          SET PHONE = CASE WHEN :setPhone = 1 THEN :phone ELSE PHONE END,
              CONTACT_EMAIL = CASE WHEN :setEmail = 1 THEN :email ELSE CONTACT_EMAIL END
        WHERE ID = :id`,
      {
        setPhone: body.phone === undefined ? 0 : 1,
        phone: body.phone || null,
        setEmail: body.contactEmail === undefined ? 0 : 1,
        email: body.contactEmail || null,
        id: user.id,
      },
    ),
  );
  return Response.json({ ok: true });
});
