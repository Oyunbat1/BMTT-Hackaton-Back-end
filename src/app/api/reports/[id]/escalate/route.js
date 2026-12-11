import { after } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { tx } from "@/lib/db";
import { HttpError, readJson, route } from "@/lib/http";
import { notifyInbox } from "@/lib/push";
import { canAct, escalate, loadReport, parseId } from "@/lib/reports";

const Body = z.object({ note: z.string().trim().max(1000).optional() });

/** Owner student ("not resolved, send higher") or staff at the current level can move it up one level. */
export const POST = route(async (req, { params }) => {
  const user = await requireUser(req);
  const id = parseId((await params).id);
  const { note } = Body.parse(await readJson(req));

  const result = await tx(async (conn) => {
    const report = await loadReport(conn, user, id);
    if (user.role !== "student" && !canAct(user, report)) {
      throw new HttpError(403, "Энэ мэдэгдэл одоо өөр түвшинд байна");
    }
    if (report.STATUS === "CLOSED") throw new HttpError(409, "Хаагдсан мэдэгдэл");
    if (report.CURRENT_LEVEL === "MINISTRY") throw new HttpError(409, "Аль хэдийн Яамны түвшинд байна");

    const to = await escalate(conn, id, report.CURRENT_LEVEL, user.id, note);
    if (!to) throw new HttpError(409, "Мэдэгдэл өөрчлөгдсөн байна, дахин ачаална уу");
    return {
      currentLevel: to,
      status: "NEW",
      push: { level: to, schoolId: report.SCHOOL_ID, reportId: id, refCode: report.REF_CODE, severity: report.SEVERITY },
    };
  });

  const { push, ...body } = result;
  after(() => notifyInbox(push));
  return Response.json(body);
});
