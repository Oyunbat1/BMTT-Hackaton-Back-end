import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { route } from "@/lib/http";
import { SOS_CATEGORY, scopeSql } from "@/lib/reports";

const ROLE_LEVEL = { school: "SCHOOL", beg: "BEG", ministry: "MINISTRY" };
const DAYS = 30;
const LIMIT = 50;

/**
 * What a staff level should hear about. Students hear about everything others do on their reports.
 * Staff hear about: a report arriving at their level (new or moved up), the student writing to them,
 * and the student confirming it is solved. Their own level's other actions are not news to them.
 */
function forStaff(level, n) {
  if (n.kind === "message") return n.senderRole === "student" && n.currentLevel === level;
  switch (n.action) {
    case "CREATED":
      return n.entryLevel === level;
    case "ESCALATED":
      return n.to === level;
    case "STATUS":
      return n.to === "CLOSED" && n.currentLevel === level;
    default:
      return false; // SEEN, in-progress, resolved...: done by staff, not for staff to be told
  }
}

/**
 * Recent actions on the reports this user may see (same visibility rule as /api/reports), made by
 * someone else. Derived from SOS_EVENT and SOS_MESSAGE, so no extra table. "Read" state is kept
 * by the app; names never appear here, so anonymous students stay anonymous.
 */
export const GET = route(async (req) => {
  const user = await requireUser(req);
  const scope = scopeSql(user);
  const binds = { ...scope.binds, actorId: user.id };

  const events = await query(
    `SELECT e.ID, e.ACTION, e.TO_VALUE, e.NOTE, e.CREATED_AT,
            r.ID AS REPORT_ID, r.REF_CODE, r.CATEGORY, r.ENTRY_LEVEL, r.CURRENT_LEVEL
       FROM SOS_EVENT e
       JOIN SOS_REPORT r ON r.ID = e.REPORT_ID
       JOIN SOS_SCHOOL s ON s.ID = r.SCHOOL_ID
      WHERE ${scope.where}
        AND (e.ACTOR_ID IS NULL OR e.ACTOR_ID <> :actorId)
        AND e.CREATED_AT > SYSTIMESTAMP - INTERVAL '${DAYS}' DAY
      ORDER BY e.CREATED_AT DESC
      FETCH FIRST 200 ROWS ONLY`,
    binds,
  );

  const messages = await query(
    `SELECT m.ID, m.SENDER_ROLE, m.CREATED_AT,
            r.ID AS REPORT_ID, r.REF_CODE, r.CATEGORY, r.ENTRY_LEVEL, r.CURRENT_LEVEL
       FROM SOS_MESSAGE m
       JOIN SOS_REPORT r ON r.ID = m.REPORT_ID
       JOIN SOS_SCHOOL s ON s.ID = r.SCHOOL_ID
      WHERE ${scope.where}
        AND m.SENDER_ID <> :actorId
        AND m.CREATED_AT > SYSTIMESTAMP - INTERVAL '${DAYS}' DAY
      ORDER BY m.CREATED_AT DESC
      FETCH FIRST 200 ROWS ONLY`,
    binds,
  );

  const common = (r) => ({
    reportId: r.REPORT_ID,
    refCode: r.REF_CODE,
    category: r.CATEGORY ?? SOS_CATEGORY,
    entryLevel: r.ENTRY_LEVEL,
    currentLevel: r.CURRENT_LEVEL,
  });

  const all = [
    ...events.map((e) => ({
      key: `E${e.ID}`,
      kind: "event",
      action: e.ACTION,
      to: e.TO_VALUE,
      note: e.ACTION === "STATUS" || e.ACTION === "ESCALATED" ? e.NOTE : null,
      at: e.CREATED_AT,
      ...common(e),
    })),
    ...messages.map((m) => ({
      key: `M${m.ID}`,
      kind: "message",
      senderRole: m.SENDER_ROLE,
      at: m.CREATED_AT,
      ...common(m),
    })),
  ];

  const level = ROLE_LEVEL[user.role];
  const mine = user.role === "student" ? all : all.filter((n) => forStaff(level, n));
  mine.sort((a, b) => new Date(b.at) - new Date(a.at));

  return Response.json({ notifications: mine.slice(0, LIMIT) });
});
