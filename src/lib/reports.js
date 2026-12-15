import { randomInt } from "node:crypto";
import { HttpError } from "./http";

export const LEVELS = ["SCHOOL", "BEG", "MINISTRY"];
export const CATEGORIES = ["physical", "verbal", "cyber", "sexual", "social", "other"];
export const SEVERITIES = ["low", "medium", "high"];

const ROLE_LEVEL = { school: "SCHOOL", beg: "BEG", ministry: "MINISTRY" };

export function nextLevel(level) {
  return LEVELS[LEVELS.indexOf(level) + 1] ?? null;
}

/**
 * THE visibility rule. A level sees a report only if entry_level <= its level <= current_level,
 * so a level the student skipped never sees it. Expects aliases r = SOS_REPORT, s = SOS_SCHOOL.
 */
export function scopeSql(user) {
  switch (user.role) {
    case "student":
      return { where: "r.STUDENT_ID = :scopeUser", binds: { scopeUser: user.id } };
    case "school":
      return {
        where: "r.SCHOOL_ID = :scopeSchool AND r.ENTRY_LEVEL = 'SCHOOL'",
        binds: { scopeSchool: user.schoolId },
      };
    case "beg":
      return {
        where:
          "s.BEG_ID = :scopeBeg AND r.ENTRY_LEVEL IN ('SCHOOL','BEG') AND r.CURRENT_LEVEL IN ('BEG','MINISTRY')",
        binds: { scopeBeg: user.begId },
      };
    case "ministry":
      return { where: "r.CURRENT_LEVEL = 'MINISTRY'", binds: {} };
    default:
      throw new HttpError(403, "Энэ үйлдлийг хийх эрхгүй");
  }
}

/** Staff may act (change status, reply) only while the report sits at their level. */
export function canAct(user, report) {
  return user.role !== "student" && ROLE_LEVEL[user.role] === report.CURRENT_LEVEL;
}

export const REPORT_COLUMNS = `r.ID, r.REF_CODE, r.STUDENT_ID, u.FULL_NAME AS STUDENT_NAME, u.PHONE AS STUDENT_PHONE, r.SCHOOL_ID,
  s.NAME AS SCHOOL_NAME, r.IS_ANONYMOUS, r.ALLOW_CONTACT, r.CATEGORY, r.SEVERITY, r.INCIDENT_AT, r.LOCATION,
  r.ENTRY_LEVEL, r.CURRENT_LEVEL, r.STATUS, r.ACKNOWLEDGED_AT, r.CREATED_AT, r.UPDATED_AT,
  r.LATITUDE, r.LONGITUDE`;

export const REPORT_FROM = `SOS_REPORT r
  JOIN SOS_SCHOOL s ON s.ID = r.SCHOOL_ID
  JOIN SOS_USER u ON u.ID = r.STUDENT_ID`;

/** Sent instead of a NULL category (see toReport). */
export const SOS_CATEGORY = "sos";

/** DB row → API shape. Anonymous reports never expose the student to staff; the phone only when the student allowed it. */
export function toReport(row, user) {
  const hide = row.IS_ANONYMOUS === 1 && user.role !== "student";
  return {
    id: row.ID,
    refCode: row.REF_CODE,
    student: hide ? null : { id: row.STUDENT_ID, name: row.STUDENT_NAME, phone: (row.ALLOW_CONTACT === 1 && row.STUDENT_PHONE) || null },
    school: { id: row.SCHOOL_ID, name: row.SCHOOL_NAME },
    isAnonymous: row.IS_ANONYMOUS === 1,
    // NULL only on the dashboard's SOS alerts (TYPE = 'sos'); the app needs a string.
    category: row.CATEGORY ?? SOS_CATEGORY,
    severity: row.SEVERITY,
    ...(row.DESCRIPTION !== undefined && { description: row.DESCRIPTION }),
    ...(row.PREVIEW !== undefined && { preview: row.PREVIEW }),
    incidentAt: row.INCIDENT_AT,
    location: row.LOCATION,
    latitude: row.LATITUDE ?? null,
    longitude: row.LONGITUDE ?? null,
    entryLevel: row.ENTRY_LEVEL,
    currentLevel: row.CURRENT_LEVEL,
    status: row.STATUS,
    acknowledgedAt: row.ACKNOWLEDGED_AT,
    createdAt: row.CREATED_AT,
    updatedAt: row.UPDATED_AT,
    canAct: canAct(user, row),
  };
}

/** Loads one report the user is allowed to see, or throws 404 (never reveals that it exists). */
export async function loadReport(conn, user, id) {
  const scope = scopeSql(user);
  const { rows } = await conn.execute(
    `SELECT ${REPORT_COLUMNS}, r.DESCRIPTION FROM ${REPORT_FROM} WHERE r.ID = :id AND ${scope.where}`,
    { id, ...scope.binds },
  );
  if (!rows?.[0]) throw new HttpError(404, "Мэдэгдэл олдсонгүй");
  return rows[0];
}

/** e: { reportId, actorId, action, from?, to?, note? } — actorId null = system */
export async function addEvent(conn, e) {
  await conn.execute(
    `INSERT INTO SOS_EVENT (REPORT_ID, ACTOR_ID, ACTION, FROM_VALUE, TO_VALUE, NOTE)
     VALUES (:reportId, :actorId, :action, :fromValue, :toValue, :note)`,
    {
      reportId: e.reportId,
      actorId: e.actorId,
      action: e.action,
      fromValue: e.from ?? null,
      toValue: e.to ?? null,
      note: e.note ?? null,
    },
  );
}

/** Moves a report one level up. Shared by manual escalation and the cron job. Returns the new level or null. */
export async function escalate(conn, reportId, from, actorId, note) {
  const to = nextLevel(from);
  if (!to) return null;
  const res = await conn.execute(
    `UPDATE SOS_REPORT
        SET CURRENT_LEVEL = :toLevel, STATUS = 'NEW', ACKNOWLEDGED_AT = NULL,
            LEVEL_SINCE = SYSTIMESTAMP, UPDATED_AT = SYSTIMESTAMP
      WHERE ID = :id AND CURRENT_LEVEL = :fromLevel AND STATUS <> 'CLOSED'`,
    { toLevel: to, id: reportId, fromLevel: from },
  );
  if (!res.rowsAffected) return null; // someone else moved it first
  await addEvent(conn, { reportId, actorId, action: "ESCALATED", from, to, note });
  return to;
}

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
export function newRefCode() {
  let code = "";
  for (let i = 0; i < 6; i++) code += REF_ALPHABET[randomInt(REF_ALPHABET.length)];
  return `SOS-${code}`;
}

export function parseId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, "Мэдэгдэл олдсонгүй");
  return id;
}
