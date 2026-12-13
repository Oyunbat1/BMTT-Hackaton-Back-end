import oracledb from "oracledb";
import { requireUser } from "@/lib/auth";
import { withConn } from "@/lib/db";
import { HttpError, route } from "@/lib/http";
import { loadReport, parseId } from "@/lib/reports";

/** The file's bytes, for anyone who may see the report (same visibility rule as the detail). */
export const GET = route(async (req, { params }) => {
  const user = await requireUser(req);
  const { id: rawId, aid: rawAid } = await params;
  const id = parseId(rawId);
  const aid = parseId(rawAid);

  const row = await withConn(async (conn) => {
    await loadReport(conn, user, id);
    const { rows } = await conn.execute(
      `SELECT MIME, DATA FROM SOS_ATTACHMENT WHERE ID = :aid AND REPORT_ID = :id`,
      { aid, id },
      { fetchInfo: { DATA: { type: oracledb.BUFFER } } },
    );
    return rows?.[0];
  });
  if (!row?.DATA) throw new HttpError(404, "Файл олдсонгүй");
  return new Response(row.DATA, {
    headers: {
      "Content-Type": row.MIME ?? "application/octet-stream",
      "Content-Length": String(row.DATA.length),
      "Cache-Control": "private, max-age=86400", // a file never changes once uploaded
    },
  });
});
