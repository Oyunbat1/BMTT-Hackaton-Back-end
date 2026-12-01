import { withConn } from "@/lib/db";

// Used on Day 1 to prove Vercel can reach Oracle.
export async function GET() {
  const started = Date.now();
  try {
    const version = await withConn(async (conn) => {
      await conn.execute("SELECT 1 FROM DUAL");
      return conn.oracleServerVersionString;
    });
    return Response.json({ ok: true, db: { ok: true, version, ms: Date.now() - started } });
  } catch (err) {
    const message = err instanceof Error ? err.message.split("\n")[0] : String(err);
    return Response.json(
      { ok: false, db: { ok: false, error: message, ms: Date.now() - started } },
      { status: 503 },
    );
  }
}
