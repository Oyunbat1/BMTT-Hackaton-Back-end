import { SignJWT, importPKCS8 } from "jose";
import { query } from "@/lib/db";

/**
 * Android push through Firebase Cloud Messaging (HTTP v1), without firebase-admin.
 *
 * Staff phones subscribe to one topic for their inbox: school_<schoolId>, beg_<begId> or ministry.
 * So no device-token table is needed. Push is optional: without FIREBASE_SERVICE_ACCOUNT it does
 * nothing, and a failed push never fails the request that caused it.
 *
 * FIREBASE_SERVICE_ACCOUNT = the whole service-account JSON from Firebase (one line is fine).
 */

let cached = null; // { token, exp }

async function accessToken(sa) {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const jwt = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(await importPKCS8(sa.private_key, "RS256"));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  if (!res.ok) throw new Error(`oauth ${res.status} ${await res.text()}`);
  const j = await res.json();
  cached = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return cached.token;
}

/** The topic of the inbox that holds a report at this level. */
async function topicFor(level, schoolId) {
  if (level === "SCHOOL") return `school_${schoolId}`;
  if (level === "MINISTRY") return "ministry";
  const rows = await query(`SELECT BEG_ID FROM SOS_SCHOOL WHERE ID = :schoolId`, { schoolId });
  return rows[0] ? `beg_${rows[0].BEG_ID}` : null;
}

/**
 * Tells the inbox at `level` that a report arrived. Never includes the student's name or the
 * description: the lock screen can be seen by anyone, and anonymous reports must stay anonymous.
 */
export async function notifyInbox({ level, schoolId, reportId, refCode, severity }) {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return;
  try {
    const sa = JSON.parse(raw);
    const topic = await topicFor(level, schoolId);
    if (!topic) return;
    const urgent = severity === "high";
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: "POST",
      headers: { authorization: `Bearer ${await accessToken(sa)}`, "content-type": "application/json" },
      body: JSON.stringify({
        message: {
          topic,
          notification: {
            title: urgent ? "Яаралтай дохио ирлээ" : "Шинэ мэдэгдэл ирлээ",
            body: `${refCode} · Апп-аа нээж шалгана уу.`,
          },
          data: { reportId: String(reportId) },
          android: { priority: "high", notification: { channel_id: "sos_alerts", sound: "default" } },
        },
      }),
    });
    if (!res.ok) console.error("push failed", topic, res.status, await res.text());
  } catch (e) {
    console.error("push failed", e.message);
  }
}
