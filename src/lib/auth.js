import { SignJWT, jwtVerify } from "jose";
import { HttpError } from "./http";

export const ROLES = ["student", "school", "beg", "ministry"];

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error("JWT_SECRET is not set");
  return new TextEncoder().encode(s);
}

/** user: { id, role, name, schoolId, begId } */
export function signToken(user) {
  return new SignJWT({ role: user.role, name: user.name, schoolId: user.schoolId, begId: user.begId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(process.env.JWT_TTL ?? "7d")
    .sign(secret());
}

/** Reads the Bearer token; throws 401/403. Pass roles to restrict access. */
/** No SOS account for this email. The app shows it as a toast; naming unknown emails was the owner's choice (2026-12-13). */
export const UNKNOWN_EMAIL = "И-мэйл буруу байна. Та @moes.edu.mn бүхий хаягаараа нэвтрэх боломжтой.";

export async function requireUser(req, ...roles) {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) throw new HttpError(401, "Дахин нэвтэрнэ үү");

  let payload;
  try {
    ({ payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] }));
  } catch {
    throw new HttpError(401, "Дахин нэвтэрнэ үү");
  }

  const user = {
    id: Number(payload.sub),
    role: payload.role,
    name: String(payload.name ?? ""),
    schoolId: payload.schoolId ?? null,
    begId: payload.begId ?? null,
  };
  if (roles.length && !roles.includes(user.role)) throw new HttpError(403, "Энэ үйлдлийг хийх эрхгүй");
  return user;
}
