import { after } from "next/server";
import oracledb from "oracledb";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { query, tx } from "@/lib/db";
import { HttpError, readJson, route } from "@/lib/http";
import { notifyInbox } from "@/lib/push";
import {
  CATEGORIES,
  LEVELS,
  REPORT_COLUMNS,
  REPORT_FROM,
  SEVERITIES,
  addEvent,
  newRefCode,
  scopeSql,
  toReport,
} from "@/lib/reports";

const CreateBody = z.object({
  category: z.enum(CATEGORIES),
  severity: z.enum(SEVERITIES).default("medium"),
  description: z.string().trim().min(5).max(5000),
  incidentAt: z.coerce.date().optional(),
  location: z.string().trim().max(300).optional(),
  targetLevel: z.enum(LEVELS).default("SCHOOL"),
  isAnonymous: z.boolean().default(false),
  // "Надтай эргэн холбогдож болно". App builds before 1.0.0+6 do not send it: they keep the old rule (named report = phone shown).
  allowContact: z.boolean().optional(),
  // GPS position of an emergency alert; the app sends it only when the student turned it on.
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracy: z.number().min(0).max(100000).optional(),
});

/** Student creates an SOS. targetLevel lets them skip the school (or the BEG). */
export const POST = route(async (req) => {
  const user = await requireUser(req, "student");
  if (!user.schoolId) throw new HttpError(400, "Сурагч сургуульд бүртгэлгүй байна");
  const body = CreateBody.parse(await readJson(req));

  const hasGeo = body.latitude !== undefined && body.longitude !== undefined;

  const result = await tx(async (conn) => {
    const refCode = newRefCode();
    const ins = await conn.execute(
      `INSERT INTO SOS_REPORT (REF_CODE, STUDENT_ID, SCHOOL_ID, IS_ANONYMOUS, ALLOW_CONTACT, CATEGORY, SEVERITY,
                               DESCRIPTION, INCIDENT_AT, LOCATION, ENTRY_LEVEL, CURRENT_LEVEL,
                               LATITUDE, LONGITUDE, ACCURACY_M, LOCATION_AT)
       VALUES (:refCode, :studentId, :schoolId, :anon, :allowContact, :category, :severity,
               :description, :incidentAt, :location, :lvl, :lvl,
               :lat, :lng, :acc, CASE WHEN :lat IS NULL THEN NULL ELSE SYSTIMESTAMP END)
       RETURNING ID INTO :id`,
      {
        refCode,
        studentId: user.id,
        schoolId: user.schoolId,
        anon: body.isAnonymous ? 1 : 0,
        allowContact: !body.isAnonymous && (body.allowContact ?? true) ? 1 : 0,
        category: body.category,
        severity: body.severity,
        description: body.description,
        incidentAt: body.incidentAt ?? null,
        location: body.location ?? null,
        lvl: body.targetLevel,
        lat: hasGeo ? body.latitude : null,
        lng: hasGeo ? body.longitude : null,
        acc: hasGeo ? (body.accuracy ?? null) : null,
        id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      },
    );
    const id = ins.outBinds.id[0];
    await addEvent(conn, { reportId: id, actorId: user.id, action: "CREATED", to: body.targetLevel });
    return { id, refCode };
  });

  // After the response, so a slow or failing push never delays or fails the report.
  after(() =>
    notifyInbox({
      level: body.targetLevel,
      schoolId: user.schoolId,
      reportId: result.id,
      refCode: result.refCode,
      severity: body.severity,
    }),
  );
  return Response.json(result, { status: 201 });
});

const ListQuery = z.object({
  status: z.string().max(20).optional(),
  level: z.enum(LEVELS).optional(),
});

/** Student: own reports. Staff: their inbox, scoped by the visibility rule. */
export const GET = route(async (req) => {
  const user = await requireUser(req);
  const filters = ListQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  const scope = scopeSql(user);

  let where = scope.where;
  const binds = { ...scope.binds };
  if (filters.status) {
    where += " AND r.STATUS = :status";
    binds.status = filters.status;
  }
  if (filters.level) {
    where += " AND r.CURRENT_LEVEL = :lvl";
    binds.lvl = filters.level;
  }

  const rows = await query(
    `SELECT ${REPORT_COLUMNS}, DBMS_LOB.SUBSTR(r.DESCRIPTION, 200, 1) AS PREVIEW
       FROM ${REPORT_FROM}
      WHERE ${where}
      ORDER BY r.UPDATED_AT DESC
      FETCH FIRST 200 ROWS ONLY`,
    binds,
  );
  return Response.json({ reports: rows.map((r) => toReport(r, user)) });
});
