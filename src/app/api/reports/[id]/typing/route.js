import { requireUser } from "@/lib/auth";
import { tx } from "@/lib/db";
import { route } from "@/lib/http";
import { canAct, loadReport, parseId } from "@/lib/reports";

/**
 * "I am typing" ping from an open chat (the app sends it at most every few seconds while the user
 * types). The other side's GET /messages then reports `typing: true` for a few seconds.
 */
export const POST = route(async (req, { params }) => {
  const user = await requireUser(req);
  const id = parseId((await params).id);
  const student = user.role === "student";

  await tx(async (conn) => {
    const report = await loadReport(conn, user, id); // visibility check
    if (report.STATUS === "CLOSED" || (!student && !canAct(user, report))) return; // can't write here anyway
    await conn.execute(
      `UPDATE SOS_REPORT SET ${student ? "STUDENT_TYPING_AT" : "STAFF_TYPING_AT"} = SYSTIMESTAMP WHERE ID = :id`,
      { id },
    );
  });

  return Response.json({ ok: true });
});
