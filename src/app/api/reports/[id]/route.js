import { after } from "next/server";
import { requireUser } from "@/lib/auth";
import { tx } from "@/lib/db";
import { route } from "@/lib/http";
import { notifyStatus } from "@/lib/push";
import { addEvent, canAct, loadReport, parseId, toReport } from "@/lib/reports";

/** Report detail + attachments + timeline. Opening a NEW report at your level marks it SEEN. */
export const GET = route(async (req, { params }) => {
  const user = await requireUser(req);
  const id = parseId((await params).id);

  let seen = false;
  const data = await tx(async (conn) => {
    const report = await loadReport(conn, user, id);

    if (canAct(user, report) && report.STATUS === "NEW") {
      const res = await conn.execute(
        `UPDATE SOS_REPORT SET STATUS = 'SEEN', ACKNOWLEDGED_AT = SYSTIMESTAMP, UPDATED_AT = SYSTIMESTAMP
          WHERE ID = :id AND STATUS = 'NEW' AND CURRENT_LEVEL = :lvl`,
        { id, lvl: report.CURRENT_LEVEL },
      );
      if (res.rowsAffected) {
        await addEvent(conn, { reportId: id, actorId: user.id, action: "SEEN", from: "NEW", to: "SEEN" });
        report.STATUS = "SEEN";
        seen = true;
      }
    }

    const attachments = await conn.execute(
      `SELECT ID, KIND, MIME, BLOB_URL, CREATED_AT FROM SOS_ATTACHMENT WHERE REPORT_ID = :id ORDER BY ID`,
      { id },
    );
    const events = await conn.execute(
      `SELECT ACTION, FROM_VALUE, TO_VALUE, NOTE, CREATED_AT FROM SOS_EVENT WHERE REPORT_ID = :id ORDER BY ID`,
      { id },
    );
    return { report, attachments: attachments.rows ?? [], events: events.rows ?? [] };
  });

  if (seen) {
    after(() =>
      notifyStatus({ studentId: data.report.STUDENT_ID, reportId: id, refCode: data.report.REF_CODE, status: "SEEN" }),
    );
  }

  return Response.json({
    report: toReport(data.report, user),
    // url: a stored file is served by /api/reports/:id/attachments/:aid (send the Bearer token).
    attachments: data.attachments.map((a) => ({
      id: a.ID,
      kind: a.KIND,
      mime: a.MIME,
      url: a.BLOB_URL ?? `/api/reports/${id}/attachments/${a.ID}`,
      createdAt: a.CREATED_AT,
    })),
    timeline: data.events.map((e) => ({
      action: e.ACTION,
      from: e.FROM_VALUE,
      to: e.TO_VALUE,
      note: e.NOTE,
      at: e.CREATED_AT,
    })),
  });
});
