import oracledb from "oracledb";
import { requireUser } from "@/lib/auth";
import { tx, withConn } from "@/lib/db";
import { HttpError, route } from "@/lib/http";

const MAX_BYTES = 512 * 1024; // the app sends a 512 px JPEG, usually 40-120 KB

/** What the bytes really are, from their first bytes; the Content-Type header is not trusted. */
function imageType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    return "image/jpeg";
  if (
    buf.length > 8 &&
    buf
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  return null;
}

/** The signed-in user's own photo, as image bytes. 404 when there is none. */
export const GET = route(async (req) => {
  const user = await requireUser(req);
  const rows = await withConn(
    async (conn) =>
      (
        await conn.execute(
          `SELECT AVATAR FROM SOS_USER WHERE ID = :id`,
          { id: user.id },
          {
            fetchInfo: { AVATAR: { type: oracledb.BUFFER } },
          },
        )
      ).rows,
  );
  const photo = rows[0]?.AVATAR;
  if (!photo) throw new HttpError(404, "Зураг байхгүй");
  return new Response(photo, {
    headers: {
      "Content-Type": imageType(photo) ?? "application/octet-stream",
      "Cache-Control": "private, max-age=86400",
    },
  });
});

/** Students set their profile photo: the raw JPEG/PNG bytes are the request body. */
export const POST = route(async (req) => {
  const user = await requireUser(req, "student");
  const photo = Buffer.from(await req.arrayBuffer());
  if (photo.length === 0) throw new HttpError(400, "Зураг сонгоно уу");
  if (photo.length > MAX_BYTES)
    throw new HttpError(413, "Зураг хэт том байна (512 KB хүртэл)");
  if (!imageType(photo))
    throw new HttpError(415, "Зөвхөн JPG эсвэл PNG зураг оруулна уу");
  await tx((conn) =>
    conn.execute(
      `UPDATE SOS_USER SET AVATAR = :photo, AVATAR_AT = SYSTIMESTAMP WHERE ID = :id`,
      {
        photo: { val: photo, type: oracledb.BLOB },
        id: user.id,
      },
    ),
  );
  return Response.json({ ok: true, avatarAt: Date.now() });
});

/** Removes the photo; the app falls back to initials. */
export const DELETE = route(async (req) => {
  const user = await requireUser(req, "student");
  await tx((conn) =>
    conn.execute(
      `UPDATE SOS_USER SET AVATAR = NULL, AVATAR_AT = NULL WHERE ID = :id`,
      { id: user.id },
    ),
  );
  return Response.json({ ok: true });
});
