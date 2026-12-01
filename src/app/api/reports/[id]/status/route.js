import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { tx } from "@/lib/db";
import { HttpError, readJson, route } from "@/lib/http";
import { addEvent, canAct, loadReport, parseId } from "@/lib/reports";

const Body = z.object({
  status: z.enum(["IN_PROGRESS", "RESOLVED", "REJECTED", "CLOSED"]),
  note: z.string().trim().max(1000).optional(),
});

/**
 * Staff at the current level: IN_PROGRESS / RESOLVED / REJECTED (REJECTED needs a note).
 * Student (owner): CLOSED, only after RESOLVED — i.e. "yes, this is solved".
 */
export const PATCH = route(async (req, { params }) => {
  const user = await requireUser(req);
  const id = parseId((await params).id);
  const { status, note } = Body.parse(await readJson(req));

  const result = await tx(async (conn) => {
    const report = await loadReport(conn, user, id);
    const from = report.STATUS;

    if (from === "CLOSED") throw new HttpError(409, "Хаагдсан мэдэгдэл");
    if (user.role === "student") {
      if (status !== "CLOSED" || from !== "RESOLVED") throw new HttpError(403, "Энэ үйлдлийг хийх эрхгүй");
    } else {
      if (!canAct(user, report)) throw new HttpError(403, "Энэ мэдэгдэл одоо өөр түвшинд байна");
      if (status === "CLOSED") throw new HttpError(403, "Энэ үйлдлийг хийх эрхгүй");
      if (status === "REJECTED" && !note) throw new HttpError(400, "Татгалзсан шалтгаан бичнэ үү");
    }
    if (from === status) return { status };

    const res = await conn.execute(
      `UPDATE SOS_REPORT
          SET STATUS = :status, UPDATED_AT = SYSTIMESTAMP,
              ACKNOWLEDGED_AT = NVL(ACKNOWLEDGED_AT, SYSTIMESTAMP)
        WHERE ID = :id AND STATUS = :fromStatus AND CURRENT_LEVEL = :lvl`,
      { status, id, fromStatus: from, lvl: report.CURRENT_LEVEL },
    );
    if (!res.rowsAffected) throw new HttpError(409, "Мэдэгдэл өөрчлөгдсөн байна, дахин ачаална уу");
    await addEvent(conn, { reportId: id, actorId: user.id, action: "STATUS", from, to: status, note });
    return { status };
  });

  return Response.json(result);
});
