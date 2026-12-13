# SOS back-end (Next.js API on Vercel + Oracle)

API only: no web pages. See `../PLAN.md` for the whole project.

## Run locally

```bash
cp .env.example .env.local   # fill in Oracle + JWT_SECRET
npm install
npm run dev                  # http://localhost:3100
```

## Endpoints so far

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET  | `/api/health` | — | Checks the Oracle connection (use it to test Vercel → Oracle) |
| POST | `/api/auth/login` | — | `{ "login", "password" }` → `{ token, user }` |
| POST | `/api/auth/password/request` | — | `{ "email" }` → emails a 6-digit code (first sign-in or forgot password) |
| POST | `/api/auth/password/reset` | — | `{ "email", "code", "password" }` → sets the password |
| GET  | `/api/me` | Bearer | Current user from the token |
| POST | `/api/reports` | student | `{ category, description, severity?, incidentAt?, location?, targetLevel?: SCHOOL\|BEG\|MINISTRY, isAnonymous? }` → `{ id, refCode }`. No daily limit |
| GET  | `/api/reports?status=&level=` | Bearer | Student: own reports. Staff: inbox scoped by role |
| GET  | `/api/reports/:id` | Bearer | Detail + attachments + timeline. Opening a NEW report at your level marks it SEEN |
| PATCH | `/api/reports/:id/status` | Bearer | Staff: `IN_PROGRESS` / `RESOLVED` / `REJECTED` (needs `note`). Student: `CLOSED` after `RESOLVED` |
| POST | `/api/reports/:id/escalate` | Bearer | Owner or staff at the current level → next level, status back to `NEW` |
| GET/POST | `/api/reports/:id/messages` | Bearer | Chat. Only staff at the current level can reply |

**Visibility rule** (`scopeSql` in `src/lib/reports.js`): a level sees a report only if
`ENTRY_LEVEL ≤ its level ≤ CURRENT_LEVEL`. A level the student skipped never sees it; anonymous reports hide the student from staff.
Staff can act only while the report is at their level; lower levels keep read-only access after escalation.

Errors are always `{ "error": "..." }` with a matching HTTP status.

## Database

- `db/schema.sql`: draft tables for the DBA to review.
- `db/seed.sql`: demo schools and BEGs, plus one account per role (`student1`, `school1`, `beg1`, `ministry1`; password `demo1234`).

## Code layout

```
src/lib/db.js      Oracle pool (thin mode, small pool), query(), tx()
src/lib/auth.js    JWT sign/verify, requireUser(req, ...roles)
src/lib/http.js    route() wrapper: HttpError / ZodError → JSON
src/proxy.js       CORS for the Flutter web build
src/app/api/**     route handlers
```
