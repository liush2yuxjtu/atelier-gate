import pg from "pg";

export const HANDOFF_SCHEMA_SQL = `-- Keep this migration in sync with HANDOFF_SCHEMA_SQL in server/handoffStore.mjs.
CREATE TABLE IF NOT EXISTS public.handoff_packs (
  pack_id text PRIMARY KEY,
  zip_bytes bytea NOT NULL,
  gallery_html text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS handoff_packs_created_at_idx
  ON public.handoff_packs (created_at DESC);

ALTER TABLE public.handoff_packs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.handoff_packs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.handoff_packs TO service_role;
`;

let pool = null;
let schemaReadyPromise = null;

function resolvePostgresUrl() {
  return (
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.POSTGRES_URL ||
    ""
  ).trim();
}

export function isHandoffStoreConfigured() {
  return Boolean(resolvePostgresUrl());
}

function getPool() {
  const rawUrl = resolvePostgresUrl();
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
      allowExitOnIdle: true,
    });
  }
  return pool;
}

async function ensureSchema(client) {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await client.query(HANDOFF_SCHEMA_SQL);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

export async function saveHandoffPackToStore({
  packId,
  zipBuffer,
  galleryHtml,
}) {
  const pgPool = getPool();
  if (!pgPool) return false;
  let client;
  try {
    client = await pgPool.connect();
    await ensureSchema(client);
    await client.query(
      `INSERT INTO public.handoff_packs (pack_id, zip_bytes, gallery_html, created_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (pack_id) DO UPDATE SET
         zip_bytes = EXCLUDED.zip_bytes,
         gallery_html = EXCLUDED.gallery_html,
         created_at = now()`,
      [packId, zipBuffer, galleryHtml],
    );
    // Prune expired packs older than 7 days to keep storage bounded.
    await client
      .query(
        "DELETE FROM public.handoff_packs WHERE created_at < now() - interval '7 days'",
      )
      .catch(() => {});
    return true;
  } catch {
    return false;
  } finally {
    client?.release();
  }
}

export async function readHandoffAssetFromStore(packId, asset) {
  const pgPool = getPool();
  if (!pgPool) return null;
  const column =
    asset === "download.zip"
      ? "zip_bytes"
      : asset === "gallery"
        ? "gallery_html"
        : null;
  if (!column) return null;
  let client;
  try {
    client = await pgPool.connect();
    await ensureSchema(client);
    const res = await client.query(
      `SELECT ${column} AS payload FROM public.handoff_packs WHERE pack_id = $1 LIMIT 1`,
      [packId],
    );
    const payload = res.rows[0]?.payload;
    if (!payload) return null;
    return Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), "utf8");
  } catch {
    return null;
  } finally {
    client?.release();
  }
}
