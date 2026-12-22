import pg from "pg";
import { postgresUrl } from "./runtime.mjs";

export const OAUTH_SCHEMA_SQL = `-- Keep this migration in sync with OAUTH_SCHEMA_SQL in server/oauthStore.mjs.
CREATE TABLE IF NOT EXISTS public.oauth_credentials (
  provider text PRIMARY KEY,
  access_token text NOT NULL,
  refresh_token text NOT NULL DEFAULT '',
  expires_at bigint NOT NULL DEFAULT 0,
  account_id text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.oauth_credentials ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.oauth_credentials FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.oauth_credentials TO service_role;
`;

let pool = null;
let schemaReadyPromise = null;

export function isOAuthStoreConfigured() {
  return Boolean(postgresUrl());
}

function getPool() {
  const rawUrl = postgresUrl();
  if (!rawUrl) return null;
  if (!pool) {
    const uri = new URL(rawUrl);
    for (const param of [
      "supa",
      "ssl",
      "sslmode",
      "sslcert",
      "sslkey",
      "sslrootcert",
      "uselibpqcompat",
    ]) {
      uri.searchParams.delete(param);
    }
    pool = new pg.Pool({
      connectionString: uri.toString(),
      ssl: { rejectUnauthorized: false },
      max: 2,
      connectionTimeoutMillis: 8_000,
      idleTimeoutMillis: 15_000,
      statement_timeout: 8_000,
      allowExitOnIdle: true,
    });
    pool.on("error", () => console.error("Atelier Gate OAuth store lost an idle PostgreSQL connection."));
  }
  return pool;
}

async function ensureSchema(client) {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await client.query(OAUTH_SCHEMA_SQL);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

function rowToCredential(row) {
  if (!row || typeof row.access_token !== "string" || row.access_token.length === 0) {
    return null;
  }
  const expires = Number(row.expires_at);
  return {
    type: "oauth",
    access: row.access_token,
    refresh: typeof row.refresh_token === "string" ? row.refresh_token : "",
    expires: Number.isFinite(expires) ? expires : 0,
    accountId: typeof row.account_id === "string" ? row.account_id : "",
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

async function readWithClient(client, provider) {
  const res = await client.query(
    `SELECT access_token, refresh_token, expires_at, account_id, updated_at
     FROM public.oauth_credentials
     WHERE provider = $1
     LIMIT 1`,
    [provider],
  );
  return rowToCredential(res.rows[0]);
}

async function writeWithClient(client, cred, provider, { force = false } = {}) {
  if (!cred || typeof cred.access !== "string" || cred.access.length === 0) {
    return false;
  }
  const expiresAt =
    typeof cred.expires === "number" && Number.isFinite(cred.expires)
      ? Math.trunc(cred.expires)
      : 0;
  const sql = force
    ? `INSERT INTO public.oauth_credentials (provider, access_token, refresh_token, expires_at, account_id, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (provider) DO UPDATE SET
         access_token = EXCLUDED.access_token,
         refresh_token = EXCLUDED.refresh_token,
         expires_at = EXCLUDED.expires_at,
         account_id = EXCLUDED.account_id,
         updated_at = now()`
    : `INSERT INTO public.oauth_credentials (provider, access_token, refresh_token, expires_at, account_id, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (provider) DO UPDATE SET
         access_token = EXCLUDED.access_token,
         refresh_token = EXCLUDED.refresh_token,
         expires_at = EXCLUDED.expires_at,
         account_id = EXCLUDED.account_id,
         updated_at = now()
       WHERE EXCLUDED.expires_at >= public.oauth_credentials.expires_at`;
  await client.query(sql, [
    provider,
    cred.access,
    typeof cred.refresh === "string" ? cred.refresh : "",
    expiresAt,
    typeof cred.accountId === "string" ? cred.accountId : "",
  ]);
  return true;
}

export async function readPersistedOAuthCredential(provider = "openai-codex") {
  let client;
  try {
    const pgPool = getPool();
    if (!pgPool) return null;
    client = await pgPool.connect();
    await ensureSchema(client);
    return await readWithClient(client, provider);
  } catch {
    return null;
  } finally {
    client?.release();
  }
}

export async function writePersistedOAuthCredential(
  cred,
  provider = "openai-codex",
  { force = false } = {},
) {
  let client;
  try {
    const pgPool = getPool();
    if (!pgPool) return false;
    client = await pgPool.connect();
    await ensureSchema(client);
    return await writeWithClient(client, cred, provider, { force });
  } catch {
    return false;
  } finally {
    client?.release();
  }
}

export async function withOAuthRefreshLock(provider = "openai-codex", fn) {
  const pgPool = getPool();
  if (!pgPool) {
    return await fn({
      locked: false,
      readLatest: async () => null,
      saveLatest: async () => false,
    });
  }

  const client = await pgPool.connect();
  let transactionStarted = false;
  let discardConnection = false;
  try {
    await ensureSchema(client);
    await client.query("BEGIN");
    transactionStarted = true;
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("SET LOCAL statement_timeout = '8s'");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["atelier_gate_oauth:" + provider]);
    const result = await fn({
      locked: true,
      readLatest: () => readWithClient(client, provider),
      saveLatest: (cred, opts) => writeWithClient(client, cred, provider, opts),
    });
    await client.query("COMMIT");
    return result;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch {
        discardConnection = true;
      }
    }
    throw error;
  } finally {
    client.release(discardConnection);
  }
}

export async function closeOAuthStorePool() {
  if (pool) {
    const active = pool;
    pool = null;
    schemaReadyPromise = null;
    await active.end().catch(() => {});
  }
}
