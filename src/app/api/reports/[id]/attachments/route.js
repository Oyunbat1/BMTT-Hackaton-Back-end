import oracledb from "oracledb";
import { requireUser } from "@/lib/auth";
import { tx } from "@/lib/db";
import { HttpError, route } from "@/lib/http";
import { sniffMedia, stripGps } from "@/lib/media";
import { loadReport, parseId } from "@/lib/reports";

const MAX_BYTES = 4 * 1024 * 1024; // under Vercel's 4.5 MB request body limit
const MAX_PER_REPORT = 6;

/** The student adds a photo or voice recording to their own report. The raw bytes are the body. */
export const POST = route(async (req, { params }) => {
  const user = await requireUser(req, "student");
  const id = parseId((await params).id);
  const data = Buffer.from(await req.arrayBuffer());
  if (data.length === 0) throw new HttpError(400, "Файл хоосон байна");
  if (data.length > MAX_BYTES)
    throw new HttpError(413, "Файл хэт том байна (4 MB хүртэл)");
  const media = sniffMedia(data);
  if (!media)
    throw new HttpError(
      415,
      "Зөвхөн зураг (JPG, PNG) эсвэл дуу бичлэг оруулна уу",
    );

  const attachmentId = await tx(async (conn) => {
    const report = await loadReport(conn, user, id); // 404 unless it is this student's report
    if (report.STATUS === "CLOSED")
      throw new HttpError(409, "Хаагдсан хүсэлтэд файл нэмэх боломжгүй");
    const count = await conn.execute(
      `SELECT COUNT(*) AS N FROM SOS_ATTACHMENT WHERE REPORT_ID = :id`,
      { id },
    );
    if (count.rows[0].N >= MAX_PER_REPORT)
      throw new HttpError(
        409,
        `Нэг хүсэлтэд ${MAX_PER_REPORT} хүртэл файл хавсаргана`,
      );
    const ins = await conn.execute(
      `INSERT INTO SOS_ATTACHMENT (REPORT_ID, KIND, MIME, DATA)
       VALUES (:id, :kind, :mime, :data) RETURNING ID INTO :out`,
      {
        id,
        kind: media.kind,
        mime: media.mime,
        data: {
          val: media.mime === "image/jpeg" ? stripGps(data) : data,
          type: oracledb.BLOB,
        },
        out: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      },
    );
    return ins.outBinds.out[0];
  });
  return Response.json(
    { id: attachmentId, kind: media.kind, mime: media.mime },
    { status: 201 },
  );
});
