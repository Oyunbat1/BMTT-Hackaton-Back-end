import oracledb from "oracledb";

// Thin mode only (no Instant Client on Vercel). Column names come back UPPERCASE.
oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
oracledb.fetchAsString = [oracledb.CLOB];

// One small pool per serverless instance, reused across hot invocations.
function getPool() {
  globalThis.sosPool ??= oracledb
    .createPool({
      user: process.env.ORACLE_USER,
      password: process.env.ORACLE_PASSWORD,
      connectString: process.env.ORACLE_CONNECT_STRING,
      poolMin: 0,
      poolMax: Number(process.env.ORACLE_POOL_MAX ?? 4),
      poolIncrement: 1,
      poolTimeout: 60,
      queueTimeout: 10_000,
    })
    .catch((err) => {
      globalThis.sosPool = undefined; // let the next request retry
      throw err;
    });
  return globalThis.sosPool;
}

export async function withConn(fn) {
  const conn = await (await getPool()).getConnection();
  conn.callTimeout = Number(process.env.ORACLE_CALL_TIMEOUT ?? 15_000);
  try {
    return await fn(conn);
  } finally {
    await conn.close();
  }
}

export async function query(sql, binds = {}) {
  return withConn(async (conn) => (await conn.execute(sql, binds)).rows ?? []);
}

/** Runs fn(conn) in one transaction: commit on success, rollback on throw. */
export async function tx(fn) {
  return withConn(async (conn) => {
    try {
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback();
      throw err;
    }
  });
}
