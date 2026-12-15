-- Keep this migration in sync with OAUTH_SCHEMA_SQL in server/oauthStore.mjs.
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
