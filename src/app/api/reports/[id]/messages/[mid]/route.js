import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { tx } from "@/lib/db";
import { HttpError, readJson, route } from "@/lib/http";
import { canAct, loadReport, parseId } from "@/lib/reports";

// One reaction per message: the last one wins, null removes it.
const Body = z.object({ reaction: z.enum(["👍", "❤️", "😂", "😮", "😢", "🙏"]).nullable() });

/** The student, or staff of the level handling the report, reacts to a chat message. */
export const PATCH = route(async (req, { params }) => {
  const user = await requireUser(req);
  const p = await params;
  const id = parseId(p.id);
  const mid = parseId(p.mid);
  const { reaction } = Body.parse(await readJson(req));

  await tx(async (conn) => {
    const report = await loadReport(conn, user, id);
    if (user.role !== "student" && !canAct(user, report)) {
      throw new HttpError(403, "Энэ мэдэгдэл одоо өөр түвшинд байна");
    }
    const res = await conn.execute(`UPDATE SOS_MESSAGE SET REACTION = :reaction WHERE ID = :mid AND REPORT_ID = :id`, {
      reaction,
      mid,
      id,
    });
    if (!res.rowsAffected) throw new HttpError(404, "Мессеж олдсонгүй");
  });
  return Response.json({ ok: true });
});
