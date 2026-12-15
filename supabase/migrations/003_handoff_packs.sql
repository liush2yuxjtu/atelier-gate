-- Keep this migration in sync with HANDOFF_SCHEMA_SQL in server/handoffStore.mjs.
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
