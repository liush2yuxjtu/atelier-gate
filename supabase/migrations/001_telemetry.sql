-- Keep this migration in sync with TELEMETRY_SCHEMA_SQL in server/telemetry.mjs.
CREATE TABLE IF NOT EXISTS public.telemetry_sessions (
  session_id text PRIMARY KEY,
  visitor_id text NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  landing_path text,
  referrer text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  device_type text,
  viewport_w integer,
  viewport_h integer,
  user_agent text,
  furthest_stage smallint NOT NULL DEFAULT 0 CHECK (furthest_stage BETWEEN 0 AND 6),
  stage_timestamps jsonb NOT NULL DEFAULT '{}'::jsonb,
  initial_preset_id text,
  last_preset_id text,
  max_gates_passed smallint NOT NULL DEFAULT 0 CHECK (max_gates_passed BETWEEN 0 AND 8),
  reached_all_gates boolean NOT NULL DEFAULT false,
  used_custom_project boolean NOT NULL DEFAULT false,
  uploaded_asset boolean NOT NULL DEFAULT false,
  generated_approval_image boolean NOT NULL DEFAULT false,
  approved_visual boolean NOT NULL DEFAULT false,
  exported_handoff boolean NOT NULL DEFAULT false,
  eval_count integer NOT NULL DEFAULT 0,
  card_confirm_count integer NOT NULL DEFAULT 0,
  total_cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  total_latency_ms bigint NOT NULL DEFAULT 0,
  traffic_class text NOT NULL DEFAULT 'external' CHECK (traffic_class IN ('external', 'developer')),
  dev_claim boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS public.telemetry_events (
  id bigserial PRIMARY KEY,
  event_uid text UNIQUE,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  session_id text NOT NULL REFERENCES public.telemetry_sessions(session_id) ON DELETE CASCADE,
  visitor_id text NOT NULL,
  event_name text NOT NULL,
  funnel_stage smallint NOT NULL CHECK (funnel_stage BETWEEN 0 AND 6),
  source text NOT NULL CHECK (source IN ('client', 'server')),
  page_path text,
  preset_id text,
  project_id text,
  gate_key text,
  card_kind text,
  latency_ms integer,
  cost_usd numeric(12,6),
  success boolean NOT NULL DEFAULT true,
  traffic_class text NOT NULL DEFAULT 'external' CHECK (traffic_class IN ('external', 'developer')),
  dev_claim boolean NOT NULL DEFAULT false,
  properties jsonb NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE public.telemetry_sessions
  ADD COLUMN IF NOT EXISTS traffic_class text NOT NULL DEFAULT 'external' CHECK (traffic_class IN ('external', 'developer')),
  ADD COLUMN IF NOT EXISTS dev_claim boolean NOT NULL DEFAULT false;

ALTER TABLE public.telemetry_events
  ADD COLUMN IF NOT EXISTS traffic_class text NOT NULL DEFAULT 'external' CHECK (traffic_class IN ('external', 'developer')),
  ADD COLUMN IF NOT EXISTS dev_claim boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS telemetry_events_time_idx ON public.telemetry_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS telemetry_events_name_time_idx ON public.telemetry_events (event_name, occurred_at DESC);
CREATE INDEX IF NOT EXISTS telemetry_events_session_time_idx ON public.telemetry_events (session_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS telemetry_events_stage_time_idx ON public.telemetry_events (funnel_stage, occurred_at DESC);
CREATE INDEX IF NOT EXISTS telemetry_events_gate_time_idx ON public.telemetry_events (gate_key, occurred_at DESC);
CREATE INDEX IF NOT EXISTS telemetry_events_card_time_idx ON public.telemetry_events (card_kind, occurred_at DESC);
CREATE INDEX IF NOT EXISTS telemetry_events_traffic_time_idx ON public.telemetry_events (traffic_class, occurred_at DESC);

ALTER TABLE public.telemetry_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telemetry_events ENABLE ROW LEVEL SECURITY;

-- One transaction covers the event insert and its corresponding session update.
CREATE OR REPLACE FUNCTION public.ingest_telemetry_batch(p_events jsonb)
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  e record;
  stage integer;
  stage_time jsonb;
  passed integer;
  ev_traffic text;
  ev_dev boolean;
  inserted integer := 0;
BEGIN
  FOR e IN
    SELECT * FROM pg_catalog.jsonb_to_recordset(p_events) AS event(
      event_uid text, occurred_at timestamptz, session_id text, visitor_id text,
      event_name text, funnel_stage smallint, source text, page_path text,
      preset_id text, project_id text, gate_key text, card_kind text,
      latency_ms integer, cost_usd numeric, success boolean, properties jsonb,
      referrer text, utm_source text, utm_medium text, utm_campaign text,
      device_type text, viewport_w integer, viewport_h integer, user_agent text,
      traffic_class text, dev_claim boolean
    )
    ORDER BY session_id, occurred_at, event_uid
  LOOP
    IF EXISTS (SELECT 1 FROM public.telemetry_events WHERE event_uid = e.event_uid) THEN
      CONTINUE;
    END IF;

    ev_dev := COALESCE(e.dev_claim, false) OR COALESCE(e.traffic_class, 'external') = 'developer'
      OR COALESCE(e.properties->>'devClaim' = 'true', false)
      OR COALESCE(e.properties->>'trafficClass', 'external') = 'developer';
    ev_traffic := CASE WHEN ev_dev THEN 'developer' ELSE 'external' END;

    BEGIN
      INSERT INTO public.telemetry_sessions (session_id, visitor_id, first_seen_at, last_seen_at, traffic_class, dev_claim)
      VALUES (e.session_id, e.visitor_id, e.occurred_at, e.occurred_at, ev_traffic, ev_dev)
      ON CONFLICT (session_id) DO NOTHING;

      PERFORM 1 FROM public.telemetry_sessions
      WHERE session_id = e.session_id AND visitor_id = e.visitor_id
      FOR NO KEY UPDATE;
      IF NOT FOUND THEN CONTINUE; END IF;

      INSERT INTO public.telemetry_events (
        event_uid, occurred_at, session_id, visitor_id, event_name, funnel_stage,
        source, page_path, preset_id, project_id, gate_key, card_kind, latency_ms,
        cost_usd, success, traffic_class, dev_claim, properties
      ) VALUES (
        e.event_uid, e.occurred_at, e.session_id, e.visitor_id, e.event_name,
        e.funnel_stage, e.source, e.page_path, e.preset_id, e.project_id, e.gate_key,
        e.card_kind, e.latency_ms, e.cost_usd, e.success, ev_traffic, ev_dev, e.properties
      ) ON CONFLICT (event_uid) DO NOTHING;
      IF NOT FOUND THEN
        -- Roll back a provisional session if another transaction won this event UID.
        RAISE SQLSTATE 'AT001';
      END IF;
    EXCEPTION WHEN SQLSTATE 'AT001' THEN
      CONTINUE;
    END;

    passed := COALESCE((e.properties->>'gatesPassed')::integer, 0);
    stage := e.funnel_stage;
    stage_time := pg_catalog.jsonb_build_object(stage::text, e.occurred_at);
    IF e.event_name = 'eval_completed' AND passed = 8 THEN
      stage := 4;
      stage_time := stage_time || pg_catalog.jsonb_build_object('4', e.occurred_at);
    END IF;

    UPDATE public.telemetry_sessions AS s SET
      first_seen_at = LEAST(s.first_seen_at, e.occurred_at),
      last_seen_at = GREATEST(s.last_seen_at, e.occurred_at),
      landing_path = CASE WHEN e.occurred_at <= s.first_seen_at
        THEN COALESCE(e.page_path, s.landing_path) ELSE COALESCE(s.landing_path, e.page_path) END,
      referrer = CASE WHEN e.occurred_at <= s.first_seen_at
        THEN COALESCE(e.referrer, s.referrer) ELSE COALESCE(s.referrer, e.referrer) END,
      utm_source = CASE WHEN e.occurred_at <= s.first_seen_at
        THEN COALESCE(e.utm_source, s.utm_source) ELSE COALESCE(s.utm_source, e.utm_source) END,
      utm_medium = CASE WHEN e.occurred_at <= s.first_seen_at
        THEN COALESCE(e.utm_medium, s.utm_medium) ELSE COALESCE(s.utm_medium, e.utm_medium) END,
      utm_campaign = CASE WHEN e.occurred_at <= s.first_seen_at
        THEN COALESCE(e.utm_campaign, s.utm_campaign) ELSE COALESCE(s.utm_campaign, e.utm_campaign) END,
      device_type = COALESCE(s.device_type, e.device_type),
      viewport_w = COALESCE(s.viewport_w, e.viewport_w),
      viewport_h = COALESCE(s.viewport_h, e.viewport_h),
      user_agent = COALESCE(s.user_agent, e.user_agent),
      furthest_stage = GREATEST(s.furthest_stage, stage),
      stage_timestamps = s.stage_timestamps || (
        SELECT pg_catalog.jsonb_object_agg(key, LEAST(value::timestamptz, (s.stage_timestamps->>key)::timestamptz))
        FROM pg_catalog.jsonb_each_text(stage_time)
      ),
      initial_preset_id = CASE WHEN e.preset_id IS NULL THEN s.initial_preset_id ELSE (
        SELECT preset_id FROM public.telemetry_events WHERE session_id = e.session_id AND preset_id IS NOT NULL
        ORDER BY occurred_at, id LIMIT 1
      ) END,
      last_preset_id = CASE WHEN e.preset_id IS NULL THEN s.last_preset_id ELSE (
        SELECT preset_id FROM public.telemetry_events WHERE session_id = e.session_id AND preset_id IS NOT NULL
        ORDER BY occurred_at DESC, id DESC LIMIT 1
      ) END,
      max_gates_passed = GREATEST(s.max_gates_passed, passed),
      reached_all_gates = s.reached_all_gates OR passed = 8,
      used_custom_project = s.used_custom_project OR COALESCE(e.preset_id = 'custom', false),
      uploaded_asset = s.uploaded_asset OR e.event_name IN ('asset_upload_photo', 'asset_upload_dxf'),
      generated_approval_image = s.generated_approval_image OR e.event_name = 'approval_image_generated',
      approved_visual = s.approved_visual OR COALESCE(
        e.event_name = 'approval_decision' AND e.properties->>'decision' = 'approved', false
      ),
      exported_handoff = s.exported_handoff OR e.event_name IN ('handoff_pack_exported', 'handoff_pack_downloaded'),
      eval_count = s.eval_count + (e.event_name IN ('eval_completed', 'eval_failed'))::integer,
      card_confirm_count = s.card_confirm_count + (e.event_name = 'card_confirmed')::integer,
      total_cost_usd = s.total_cost_usd + COALESCE(e.cost_usd, 0),
      total_latency_ms = s.total_latency_ms + COALESCE(e.latency_ms, 0),
      traffic_class = CASE WHEN s.traffic_class = 'developer' OR ev_dev THEN 'developer' ELSE 'external' END,
      dev_claim = s.dev_claim OR ev_dev
    WHERE s.session_id = e.session_id;
    inserted := inserted + 1;
  END LOOP;
  RETURN inserted;
END;
$$;

CREATE OR REPLACE VIEW public.v_funnel_summary WITH (security_invoker = true) AS
SELECT stage, count(s.session_id) AS sessions,
  COALESCE(round(100.0 * count(s.session_id) / NULLIF((SELECT count(*) FROM public.telemetry_sessions WHERE traffic_class = 'external'), 0), 2), 0) AS pct_of_total
FROM generate_series(0, 6) AS stages(stage)
LEFT JOIN public.telemetry_sessions s ON s.traffic_class = 'external' AND (
  CASE
    WHEN stages.stage <= 3 THEN s.furthest_stage >= stages.stage
    WHEN stages.stage = 4 THEN s.stage_timestamps ? '4'
    ELSE (s.stage_timestamps ? '4') AND s.furthest_stage >= stages.stage
  END
)
GROUP BY stages.stage ORDER BY stages.stage;

CREATE OR REPLACE VIEW public.v_gate_pass_rates WITH (security_invoker = true) AS
WITH gate_keys(gate_key) AS (
  VALUES ('views'), ('color'), ('fabric'), ('trim'), ('sleeve'), ('silhouette'), ('closure'), ('pattern')
), samples AS (
  SELECT gate.key, gate.value::numeric AS probability
  FROM public.telemetry_events e
  CROSS JOIN LATERAL jsonb_each_text(e.properties->'gates') AS gate
  WHERE e.traffic_class = 'external' AND e.event_name = 'eval_completed' AND e.success
), confirms AS (
  SELECT gate_key, count(*) AS confirm_count FROM public.telemetry_events
  WHERE traffic_class = 'external' AND event_name = 'card_confirmed' GROUP BY gate_key
)
SELECT g.gate_key, count(s.probability) AS eval_samples,
  COALESCE(avg(s.probability), 0) AS avg_probability,
  COALESCE(100.0 * count(*) FILTER (WHERE s.probability >= 0.72) / NULLIF(count(s.probability), 0), 0) AS pass_rate_pct,
  COALESCE(c.confirm_count, 0) AS confirm_count
FROM gate_keys g LEFT JOIN samples s ON s.key = g.gate_key LEFT JOIN confirms c USING (gate_key)
GROUP BY g.gate_key, c.confirm_count;

CREATE OR REPLACE VIEW public.v_card_usage WITH (security_invoker = true) AS
WITH card_kinds(card_kind) AS (
  VALUES ('view_pair'), ('color_sampling'), ('fabric_drape'), ('surface_splicing'), ('silhouette_stage'),
    ('hem_occlusion'), ('sleeve_armhole'), ('strap_shoulder'), ('landmark_pins'), ('corset_shaping'),
    ('ruching_pleats'), ('closure_studio'), ('dxf_frame'), ('image_approval'), ('ready_seal')
), counts AS (
  SELECT card_kind,
    count(*) FILTER (WHERE event_name = 'card_opened') AS opens,
    count(*) FILTER (WHERE event_name = 'card_confirmed') AS confirms
  FROM public.telemetry_events WHERE traffic_class = 'external' AND card_kind IS NOT NULL GROUP BY card_kind
)
SELECT k.card_kind, COALESCE(c.opens, 0) AS opens, COALESCE(c.confirms, 0) AS confirms,
  COALESCE(100.0 * LEAST(c.confirms, c.opens) / NULLIF(c.opens, 0), 0) AS confirm_rate_pct
FROM card_kinds k LEFT JOIN counts c USING (card_kind);

CREATE OR REPLACE VIEW public.v_api_performance WITH (security_invoker = true) AS
WITH endpoints(endpoint) AS (VALUES ('evaluate'), ('generate_approval_image'), ('export_handoff_pack'))
SELECT a.endpoint, count(e.id) AS calls,
  COALESCE(100.0 * count(e.id) FILTER (WHERE e.success) / NULLIF(count(e.id), 0), 0) AS success_rate_pct,
  COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY e.latency_ms), 0) AS p50_latency_ms,
  COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY e.latency_ms), 0) AS p95_latency_ms,
  COALESCE(sum(e.cost_usd), 0) AS total_cost_usd
FROM endpoints a LEFT JOIN public.telemetry_events e ON e.traffic_class = 'external' AND e.source = 'server' AND a.endpoint = CASE
  WHEN e.event_name IN ('eval_completed', 'eval_failed') THEN 'evaluate'
  WHEN e.event_name IN ('approval_image_generated', 'approval_image_failed') THEN 'generate_approval_image'
  WHEN e.event_name IN ('handoff_pack_exported', 'handoff_export_failed') THEN 'export_handoff_pack'
END
GROUP BY a.endpoint;

REVOKE ALL ON public.telemetry_sessions, public.telemetry_events, public.v_funnel_summary,
  public.v_gate_pass_rates, public.v_card_usage, public.v_api_performance FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.telemetry_events_id_seq FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ingest_telemetry_batch(jsonb) FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.telemetry_sessions, public.telemetry_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.telemetry_events_id_seq TO service_role;
GRANT SELECT ON public.v_funnel_summary, public.v_gate_pass_rates, public.v_card_usage, public.v_api_performance TO service_role;
GRANT EXECUTE ON FUNCTION public.ingest_telemetry_batch(jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
