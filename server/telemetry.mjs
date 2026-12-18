import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { GATE_PASS_THRESHOLD } from "./machines/gateRoutingMachine.mjs";

export const TELEMETRY_SCHEMA_SQL = `-- Keep this migration in sync with TELEMETRY_SCHEMA_SQL in server/telemetry.mjs.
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
`;

const CLIENT_STAGES = {
  site_page_view: 0,
  site_scroll_depth: 0,
  site_video_play: 0,
  site_video_progress: 0,
  site_changelog_filter: 0,
  site_cta_click: 0,
  app_session_start: 1,
  project_reset_canvas: 1,
  ui_panel_toggle: 1,
  project_preset_select: 2,
  project_create_new: 2,
  asset_upload_photo: 2,
  asset_upload_dxf: 2,
  asset_canvas_drop: 2,
  photo_pin_added: 2,
  eval_started: 3,
  card_opened: 3,
  card_confirmed: 3,
  talk_prompt_sent: 3,
  disambiguation_picked: 3,
  gate_milestone_reached: 3,
  approval_card_opened: 5,
  approval_image_requested: 5,
  approval_decision: 5,
  approval_review_sheet_exported: 5,
  handoff_export_requested: 3,
  handoff_pack_downloaded: 6,
};

const SERVER_RESULTS = {
  eval_completed: { stage: 3, endpoint: "evaluate", success: true },
  eval_failed: { stage: 3, endpoint: "evaluate", success: false },
  approval_image_generated: { stage: 5, endpoint: "generate_approval_image", success: true },
  approval_image_failed: { stage: 5, endpoint: "generate_approval_image", success: false },
  handoff_pack_exported: { stage: 6, endpoint: "export_handoff_pack", success: true },
  handoff_export_failed: { stage: 3, endpoint: "export_handoff_pack", success: false },
};

const STAGES = [
  ["landing", "Landing", "Enter the site or workspace"],
  ["workspace", "Workspace", "Start a workspace session"],
  ["intake", "Intake", "Choose a project or add evidence"],
  ["evaluate", "Evaluate", "Run a check or work with a gate card"],
  ["converge", "Converge", "Pass all eight verification gates"],
  ["approval", "Approval", "Open or use visual approval"],
  ["handoff", "Handoff", "Export or download the handoff pack"],
];

const GATES = {
  views: "Views",
  color: "Color",
  fabric: "Fabric",
  trim: "Trim",
  sleeve: "Sleeve",
  silhouette: "Silhouette",
  closure: "Closure",
  pattern: "Pattern",
};

const CARDS = {
  view_pair: "View pair",
  color_sampling: "Color sampling",
  fabric_drape: "Fabric drape",
  surface_splicing: "Surface splicing",
  silhouette_stage: "Silhouette",
  hem_occlusion: "Hem occlusion",
  sleeve_armhole: "Sleeve & armhole",
  strap_shoulder: "Strap & shoulder",
  landmark_pins: "Neckline & trim",
  corset_shaping: "Corset shaping",
  ruching_pleats: "Ruching & pleats",
  closure_studio: "Closure",
  dxf_frame: "DXF pattern",
  image_approval: "Image approval",
  ready_seal: "Handoff pack",
};

const PRESETS = new Set([
  "draped-maxi", "ivory-corset", "clo-fuz0473", "clo-sya0942",
  "honey-halter", "pink-mermaid", "charcoal-knit", "custom",
]);
const APPROVAL_PRESETS = new Set([
  "missing_back", "unoccluded_front", "front_straighten", "sketch_to_real",
  "fabric_silhouette", "sleeve_proportion", "length_slit", "neckline_strap_edit",
  "collar_shoulder_zoom", "back_neck_hairup_zoom",
  "ruching_knot_macro", "corset_boning_macro", "lace_sheer_macro",
  "front_closure_macro", "side_closure_macro", "back_closure_macro",
  "final_signoff", "style3d_target", "size_base_fit", "external_review_sheet",
]);
const PAGES = new Set(["/", "/app", "/blog", "/changelog", "/compare"]);
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const CUSTOM_PROJECT = /^custom-\d{13}$/;
const RANGE_MS = { "24h": 86_400_000, "7d": 604_800_000, "30d": 2_592_000_000, all: 0 };
const TRAFFIC_MODES = new Set(["external", "developer", "all"]);
const DEFAULT_PRODUCTION_HOSTS = new Set(["atelier-gate.vercel.app", "atelier.inkwellnote.com"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const AUTOMATED_UA = /HeadlessChrome|vercel-favicon|PhantomJS|Playwright|Puppeteer|Selenium|DuckDuckBot|Googlebot|Bingbot|RecordedFuture|Slurp|Baiduspider|YandexBot|AhrefsBot|SemrushBot|GPTBot|ClaudeBot|Bytespider|crawler|spider|scrapy/i;
const DEVELOPER_UA = /T3CodeBeta|Electron\/|^curl\/|^Python-urllib\/|^node$|^Undici/i;
const SCHEMA_ERRORS = new Set(["PGRST202", "PGRST204", "PGRST205", "42P01", "42703", "42883"]);
const ENDPOINTS = ["evaluate", "generate_approval_image", "export_handoff_pack"];
const APPROVAL_COUNTERS = {
  approval_card_opened: "opened",
  approval_image_requested: "requested",
  approval_image_generated: "generated",
  approval_image_failed: "failed",
  approval_review_sheet_exported: "reviewSheetExported",
};
const EVENT_COLUMNS =
  "id,occurred_at,session_id,visitor_id,event_name,funnel_stage,source,preset_id,gate_key,card_kind,latency_ms,cost_usd,success,traffic_class,dev_claim,properties";

const pick = (value, allowed) => allowed.includes(value) ? value : null;
const own = (object, key) => typeof key === "string" && Object.hasOwn(object, key);
const opaqueId = (value) => typeof value === "string" && UUID.test(value) ? value.toLowerCase() : null;
const finite = (value, min, max) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : null;
const integer = (value, min, max) => Number.isInteger(value) ? finite(value, min, max) : null;

function presetOf(value) {
  if (PRESETS.has(value)) return value;
  return typeof value === "string" && CUSTOM_PROJECT.test(value) ? "custom" : null;
}

function pageOf(value) {
  if (typeof value !== "string" || value.length > 2048 || !value.startsWith("/")) return null;
  const path = value.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  return PAGES.has(path) ? path : null;
}

const REGISTERED_REFERRERS = {
  "atelier-gate.vercel.app": "https://atelier-gate.vercel.app",
  "atelier.inkwellnote.com": "https://atelier.inkwellnote.com",
  "atelier-landing.inkwellnote.com": "https://atelier-landing.inkwellnote.com",
  "github.com": "https://github.com",
  "google.com": "https://google.com",
  "bing.com": "https://bing.com",
  "duckduckgo.com": "https://duckduckgo.com",
  "x.com": "https://x.com",
  "twitter.com": "https://twitter.com",
  "linkedin.com": "https://linkedin.com",
  "reddit.com": "https://reddit.com",
  "producthunt.com": "https://producthunt.com",
  "news.ycombinator.com": "https://news.ycombinator.com",
  "youtube.com": "https://youtube.com",
  "instagram.com": "https://instagram.com",
  "pinterest.com": "https://pinterest.com",
  "xiaohongshu.com": "https://xiaohongshu.com",
  "zhihu.com": "https://zhihu.com",
  "vercel.com": "https://vercel.com",
};
const REGISTERED_REFERRER_DOMAINS = Object.keys(REGISTERED_REFERRERS);
const UTM_SOURCES = new Set([
  "direct", "newsletter", "blog", "changelog", "compare", "github", "google",
  "bing", "x", "twitter", "linkedin", "reddit", "producthunt", "hackernews",
  "youtube", "instagram", "pinterest", "xiaohongshu", "zhihu", "vercel", "partner",
]);
const UTM_MEDIUMS = new Set([
  "organic", "social", "email", "referral", "docs", "video", "demo", "cpc", "paid", "web",
]);
const UTM_CAMPAIGNS = new Set([
  "launch", "v7_release", "telemetry_funnel", "compare_cad", "changelog_demo", "blog_essay", "beta",
]);

function referrerOrigin(value) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    if (isIP(host.replace(/^\[|\]$/g, "")) || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host)) return null;
    if (own(REGISTERED_REFERRERS, host)) return REGISTERED_REFERRERS[host];
    const matched = REGISTERED_REFERRER_DOMAINS.find((domain) => host.endsWith(`.${domain}`));
    return matched ? REGISTERED_REFERRERS[matched] : null;
  } catch {
    return null;
  }
}

function campaignToken(value, allowed) {
  if (typeof value !== "string" || value.length > 256) return null;
  const normalized = value.trim().toLowerCase();
  return allowed.has(normalized) ? normalized : null;
}

function browserFamily(value) {
  if (typeof value !== "string" || value.length > 2048) return null;
  const platform = /iPhone|iPad/.test(value) ? "iOS"
    : /Android/.test(value) ? "Android"
      : /Windows/.test(value) ? "Windows"
        : /Macintosh/.test(value) ? "macOS"
          : /Linux/.test(value) ? "Linux" : null;
  const headless = value.match(/HeadlessChrome\/(\d{1,3})/i);
  if (headless) return `HeadlessChrome/${headless[1]}${platform ? ` (${platform})` : ""}`;
  const t3 = value.match(/T3CodeBeta\/(\d{1,3})/i);
  if (t3) return `T3CodeBeta/${t3[1]}${platform ? ` (${platform})` : ""}`;
  const browser = /(?:EdgA?|EdgiOS|OPR|Chrome|CriOS|Firefox|FxiOS|Version)\/(\d{1,3})/g;
  const versions = Array.from(value.matchAll(browser));
  const version = versions.find(([token]) => /^(?:Edg|OPR)/.test(token)) ?? versions[0];
  if (!version) return null;
  const family = version[0].split("/")[0];
  const label = { Edg: "Edge", EdgA: "Edge", EdgiOS: "Edge", OPR: "Opera", CriOS: "Chrome", FxiOS: "Firefox", Version: "Safari" }[family] ?? family;
  return `${label}/${version[1]}${platform ? ` (${platform})` : ""}`;
}

function productionHosts(env = process.env) {
  const configured = typeof env?.TELEMETRY_PRODUCTION_HOSTS === "string"
    ? env.TELEMETRY_PRODUCTION_HOSTS.split(",").map((host) => host.trim().toLowerCase()).filter(Boolean)
    : [];
  return configured.length ? new Set([...DEFAULT_PRODUCTION_HOSTS, ...configured]) : DEFAULT_PRODUCTION_HOSTS;
}

function extractHost(value) {
  if (typeof value !== "string") return "";
  const first = value.split(",", 1)[0].trim();
  if (!first) return "";
  try {
    const parsed = /^https?:\/\//i.test(first) ? new URL(first) : new URL(`https://${first}`);
    return parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  } catch {
    return "";
  }
}

export function isPreviewHost(host, env = process.env) {
  if (env?.VERCEL_ENV === "preview") return true;
  const normalized = extractHost(host);
  if (!normalized) return false;
  return normalized.endsWith(".vercel.app") && !productionHosts(env).has(normalized);
}

export function isLocalHost(host) {
  const normalized = extractHost(host);
  return LOCAL_HOSTS.has(normalized) || normalized.endsWith(".local");
}

export function isAutomatedUserAgent(value) {
  return typeof value === "string" && AUTOMATED_UA.test(value);
}

export function isDeveloperUserAgent(value) {
  return typeof value === "string" && DEVELOPER_UA.test(value);
}

function hasDeveloperCookie(cookieHeader) {
  if (typeof cookieHeader !== "string" || !cookieHeader) return false;
  return /(?:^|;\s*)ag_dev=1(?:;|$)/.test(cookieHeader);
}

export function classifyRequestTraffic(req, env = process.env) {
  const headers = req?.headers ?? {};
  const hosts = [headers["x-forwarded-host"], headers.host, headers.origin, headers.referer]
    .map(extractHost)
    .filter(Boolean);
  if (env?.VERCEL_ENV === "preview" || hosts.some((host) => isPreviewHost(host, env))) {
    return { filteredReason: "preview_host", developerClaim: false, trafficClass: "external" };
  }
  const ua = typeof headers["user-agent"] === "string" ? headers["user-agent"] : "";
  if (isAutomatedUserAgent(ua)) {
    return { filteredReason: "automated_ua", developerClaim: false, trafficClass: "external" };
  }
  const devHeader = String(headers["x-atelier-dev"] ?? "").trim().toLowerCase();
  const developerClaim = devHeader === "1" || devHeader === "true"
    || hasDeveloperCookie(headers.cookie)
    || hosts.some((host) => isLocalHost(host))
    || isDeveloperUserAgent(ua);
  return {
    filteredReason: null,
    developerClaim,
    trafficClass: developerClaim ? "developer" : "external",
  };
}

const propertyKeys = {
  site_scroll_depth: ["percent"],
  site_video_play: ["video"],
  site_video_progress: ["video", "percent"],
  site_changelog_filter: ["filter"],
  site_cta_click: ["target"],
  asset_upload_photo: ["side"],
  asset_canvas_drop: ["fileCount", "hasPhoto", "hasDxf"],
  gate_milestone_reached: ["gatesPassed"],
  ui_panel_toggle: ["panel", "open"],
  approval_card_opened: ["approvalPreset"],
  approval_image_requested: ["approvalPreset"],
  approval_image_generated: ["approvalPreset", "statusCode"],
  approval_image_failed: ["approvalPreset", "statusCode"],
  approval_decision: ["decision", "approvalPreset"],
  approval_review_sheet_exported: ["approvalPreset"],
  handoff_export_requested: ["format"],
  handoff_pack_downloaded: ["format"],
  handoff_pack_exported: ["statusCode"],
  handoff_export_failed: ["statusCode"],
  eval_completed: ["gates", "statusCode"],
  eval_failed: ["statusCode"],
};

function cleanProperties(name, raw) {
  if (!raw || typeof raw !== "object") return {};
  const propertyValue = {
    percent: () => pick(raw.percent, [25, 50, 75, 100]),
    video: () => pick(raw.video, ["v1", "v2", "v3", "v4", "v5", "v6", "v7"]),
    filter: () => pick(raw.filter, ["all", "latest", "mid", "early"]),
    target: () => pageOf(raw.target),
    side: () => pick(raw.side, ["front", "back"]),
    fileCount: () => integer(raw.fileCount, 1, 1000),
    hasPhoto: () => typeof raw.hasPhoto === "boolean" ? raw.hasPhoto : null,
    hasDxf: () => typeof raw.hasDxf === "boolean" ? raw.hasDxf : null,
    gatesPassed: () => integer(raw.gatesPassed, 0, 8),
    panel: () => pick(raw.panel, ["catalog", "review", "tray", "tray_collapse", "ai_strip"]),
    open: () => typeof raw.open === "boolean" ? raw.open : null,
    approvalPreset: () => APPROVAL_PRESETS.has(raw.approvalPreset) ? raw.approvalPreset : null,
    decision: () => pick(raw.decision, ["approved", "rejected"]),
    format: () => pick(raw.format, ["zip", "gallery"]),
    statusCode: () => integer(raw.statusCode, 200, 599),
    gates: () => Object.fromEntries(Object.keys(GATES).flatMap((gate) => {
      const probability = finite(raw.gates?.[gate], 0, 1);
      return probability === null ? [] : [[gate, probability]];
    })),
  };
  const properties = {};
  for (const key of propertyKeys[name] ?? []) {
    const value = propertyValue[key]();
    if (value !== null) properties[key] = value;
  }
  if (name === "eval_completed" && properties.gates) {
    properties.gatesPassed = Object.values(properties.gates).filter((probability) => probability >= GATE_PASS_THRESHOLD).length;
  }
  return properties;
}

export function sanitizeEvent(raw, {
  source = "client", sessionId, visitorId, developerClaim = false, trafficClass = "external",
  filteredReason = null, now = Date.now(),
} = {}) {
  if (filteredReason) return null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rawUserAgent = raw.userAgent ?? raw.user_agent;
  if (isAutomatedUserAgent(rawUserAgent)) return null;
  const eventName = raw.eventName ?? raw.event_name ?? raw.name;
  const server = source === "server" && own(SERVER_RESULTS, eventName) ? SERVER_RESULTS[eventName] : null;
  if (!server && (source !== "client" || !own(CLIENT_STAGES, eventName))) return null;
  const sid = opaqueId(sessionId ?? raw.sessionId ?? raw.session_id);
  const vid = opaqueId(visitorId ?? raw.visitorId ?? raw.visitor_id);
  if (!sid || !vid) return null;

  const isDeveloper = Boolean(
    developerClaim
    || trafficClass === "developer"
    || raw.developerClaim === true
    || raw.dev_claim === true
    || raw.trafficClass === "developer"
    || raw.traffic_class === "developer"
    || isDeveloperUserAgent(rawUserAgent),
  );
  const normalizedTraffic = isDeveloper ? "developer" : "external";
  const properties = cleanProperties(eventName, raw.properties);
  if (isDeveloper) {
    properties.trafficClass = "developer";
    properties.devClaim = true;
  }
  let stage = server?.stage ?? CLIENT_STAGES[eventName];
  if (eventName === "gate_milestone_reached" && properties.gatesPassed === 8) stage = 4;
  const time = raw.occurredAt ?? raw.occurred_at;
  const timestamp = typeof time === "number" ? time
    : typeof time === "string" && time.length <= 40 ? Date.parse(time) : NaN;
  const validTime = Number.isFinite(timestamp) && timestamp >= now - RANGE_MS["30d"] && timestamp <= now + 60_000;
  const rawProject = raw.projectId ?? raw.project_id;
  const preset = presetOf(raw.presetId ?? raw.preset_id) ?? presetOf(rawProject);
  const project = typeof rawProject === "string" && CUSTOM_PROJECT.test(rawProject) ? rawProject : preset;
  const latency = server ? integer(raw.latencyMs ?? raw.latency_ms, 0, 900_000) : null;
  const cost = server ? finite(raw.costUsd ?? raw.cost_usd, 0, 10_000) : null;
  const gate = raw.gateKey ?? raw.gate_key;
  const card = raw.cardKind ?? raw.card_kind;
  return {
    event_uid: opaqueId(raw.eventUid ?? raw.event_uid) ?? randomUUID(),
    occurred_at: new Date(validTime ? Math.min(timestamp, now) : now).toISOString(),
    session_id: sid,
    visitor_id: vid,
    event_name: eventName,
    funnel_stage: stage,
    source,
    page_path: pageOf(raw.pagePath ?? raw.page_path) ?? (server ? "/app" : null),
    preset_id: preset,
    project_id: project,
    gate_key: own(GATES, gate) ? gate : null,
    card_kind: own(CARDS, card) ? card : null,
    latency_ms: latency,
    cost_usd: cost === null ? null : Number(cost.toFixed(6)),
    success: server?.success ?? true,
    traffic_class: normalizedTraffic,
    dev_claim: isDeveloper,
    properties,
    referrer: referrerOrigin(raw.referrer),
    utm_source: campaignToken(raw.utmSource ?? raw.utm_source, UTM_SOURCES),
    utm_medium: campaignToken(raw.utmMedium ?? raw.utm_medium, UTM_MEDIUMS),
    utm_campaign: campaignToken(raw.utmCampaign ?? raw.utm_campaign, UTM_CAMPAIGNS),
    device_type: pick(raw.deviceType ?? raw.device_type, ["desktop", "tablet", "mobile"]),
    viewport_w: integer(raw.viewportW ?? raw.viewport_w, 1, 10_000),
    viewport_h: integer(raw.viewportH ?? raw.viewport_h, 1, 10_000),
    user_agent: browserFamily(rawUserAgent),
  };
}

let restClient;
let connectionPool;
let schemaReady;

const postgresUrl = () => process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL;
const restConfigured = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

export function isTelemetryConfigured() {
  return restConfigured() || Boolean(postgresUrl());
}

export function requestTelemetryIdentity(req) {
  const traffic = classifyRequestTraffic(req);
  return {
    sessionId: req?.headers?.["x-atelier-session-id"],
    visitorId: req?.headers?.["x-atelier-visitor-id"],
    developerClaim: traffic.developerClaim,
    trafficClass: traffic.trafficClass,
    filteredReason: traffic.filteredReason,
  };
}

function supabase() {
  if (!restClient) {
    restClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return restClient;
}

function postgres() {
  if (!connectionPool) {
    const uri = new URL(postgresUrl());
    for (const param of ["supa", "ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "uselibpqcompat"]) {
      uri.searchParams.delete(param);
    }
    connectionPool = new pg.Pool({
      connectionString: uri.toString(),
      ssl: { rejectUnauthorized: false },
      max: 3,
      allowExitOnIdle: true,
      connectionTimeoutMillis: 2_000,
      statement_timeout: 8_000,
    });
    connectionPool.on("error", () => {});
  }
  return connectionPool;
}

export async function ensureTelemetrySchema() {
  if (!postgresUrl()) return false;
  schemaReady ??= (async () => {
    const client = await postgres().connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(684551200183)");
      await client.query(TELEMETRY_SCHEMA_SQL);
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

async function withDeadline(ms, work) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("Telemetry request timed out"));
    }, ms);
  });
  try {
    return await Promise.race([work(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

async function withStorage(rest, direct, signal) {
  if (restConfigured()) {
    try {
      return { data: await rest(supabase()), storageMode: "supabase-rest" };
    } catch (error) {
      if (!postgresUrl() || !SCHEMA_ERRORS.has(error?.code)) throw error;
      signal.throwIfAborted();
    }
  }
  if (postgresUrl()) {
    await ensureTelemetrySchema();
    signal.throwIfAborted();
    return { data: await direct(postgres()), storageMode: "postgres" };
  }
  return { data: null, storageMode: "unconfigured" };
}

async function storeEvents(events, signal) {
  return withStorage(
    async (client) => {
      const { data, error } = await client.rpc("ingest_telemetry_batch", { p_events: events }).abortSignal(signal);
      if (error) throw error;
      return data;
    },
    async (pool) => {
      const { rows } = await pool.query(
        "SELECT public.ingest_telemetry_batch($1::jsonb) AS inserted", [JSON.stringify(events)],
      );
      return rows[0].inserted;
    },
    signal,
  );
}

export async function ingestTelemetryBatch(events, identity = {}) {
  const batch = Array.isArray(events) ? events.slice(0, 50) : [];
  if (identity.filteredReason) {
    return {
      accepted: 0,
      received: batch.length,
      valid: batch.length,
      filtered: batch.length,
      filterReason: identity.filteredReason,
      storageMode: "filtered",
    };
  }
  const now = Date.now();
  let automatedFiltered = 0;
  const clean = [];
  for (const event of batch) {
    if (event && typeof event === "object" && isAutomatedUserAgent(event.userAgent ?? event.user_agent)) {
      automatedFiltered += 1;
      continue;
    }
    const sanitized = sanitizeEvent(event, { ...identity, source: "client", now });
    if (sanitized) clean.push(sanitized);
  }
  if (!clean.length) {
    if (automatedFiltered > 0) {
      return {
        accepted: 0,
        received: batch.length,
        valid: 0,
        filtered: automatedFiltered,
        filterReason: "automated_ua",
        storageMode: "filtered",
      };
    }
    return { accepted: 0, received: batch.length, valid: 0 };
  }
  const result = await withDeadline(10_000, (signal) => storeEvents(clean, signal));
  const summary = {
    accepted: result.data ?? 0,
    received: batch.length,
    valid: clean.length,
    storageMode: result.storageMode,
  };
  if (automatedFiltered > 0) summary.filtered = automatedFiltered;
  return summary;
}

export async function recordServerTelemetry(event, { timeoutMs = 2_500 } = {}) {
  try {
    if (!isTelemetryConfigured() || event?.filteredReason) return false;
    const clean = sanitizeEvent(event, {
      source: "server",
      developerClaim: Boolean(event?.developerClaim),
      trafficClass: event?.trafficClass,
      filteredReason: event?.filteredReason ?? null,
    });
    if (!clean) return false;
    const { data } = await withDeadline(timeoutMs, (signal) => storeEvents([clean], signal));
    return data === 1;
  } catch {
    return false;
  }
}

const countPct = (hits, total) => total > 0 ? Math.round(hits / total * 10_000) / 100 : 0;
const rounded = (value, precision) => Number(value.toFixed(precision));
const displaySessionId = (id) => createHash("sha256").update(id).digest("hex").slice(0, 12);
const compareOccurrence = (a, b) => a.time - b.time || (Number(a.event.id) || 0) - (Number(b.event.id) || 0);
const day = (timestamp) => new Date(timestamp).toISOString().slice(0, 10);
const countInto = (object, key) => { object[key] = (object[key] ?? 0) + 1; };
const approvalCounts = () => ({
  opened: 0, requested: 0, generated: 0, failed: 0, approved: 0, rejected: 0, reviewSheetExported: 0,
});

function windowOf(range, preset, traffic, now) {
  const validRange = own(RANGE_MS, range) ? range : "7d";
  const validTraffic = TRAFFIC_MODES.has(traffic) ? traffic : "external";
  return {
    range: validRange,
    preset: presetOf(preset) ?? "all",
    traffic: validTraffic,
    since: RANGE_MS[validRange] ? new Date(now - RANGE_MS[validRange]).toISOString() : null,
    generatedAt: new Date(now).toISOString(),
  };
}

function eventIsDeveloper(event) {
  return Boolean(
    event?.traffic_class === "developer"
    || event?.dev_claim === true
    || event?.properties?.trafficClass === "developer"
    || event?.properties?.devClaim === true,
  );
}

function percentile(sorted, fraction) {
  if (!sorted.length) return 0;
  const index = (sorted.length - 1) * fraction;
  const lower = Math.floor(index);
  return rounded(sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower), 2);
}

function newSession(event, time, trafficClass) {
  return {
    visitorId: event.visitor_id,
    trafficClass,
    firstSeenAt: time,
    lastSeenAt: time,
    stages: Array(7).fill(null),
    furthestStage: 0,
    initialPresetId: null,
    lastPresetId: null,
    maxGatesPassed: 0,
    evalCount: 0,
    cardConfirmCount: 0,
    totalCostUsd: 0,
  };
}

function addSessionEvent(session, event, time, stage) {
  if (session.stages[stage] === null) session.stages[stage] = time;
  session.furthestStage = Math.max(session.furthestStage, stage);
  session.lastSeenAt = time;
  if (event.preset_id) {
    session.initialPresetId ??= event.preset_id;
    session.lastPresetId = event.preset_id;
  }
  const passed = integer(event.properties?.gatesPassed, 0, 8) ?? 0;
  session.maxGatesPassed = Math.max(session.maxGatesPassed, passed);
  if (event.event_name === "eval_completed" && passed === 8) {
    session.stages[4] ??= time;
    session.furthestStage = Math.max(session.furthestStage, 4);
  }
  if (SERVER_RESULTS[event.event_name]?.endpoint === "evaluate") session.evalCount += 1;
  if (event.event_name === "card_confirmed") session.cardConfirmCount += 1;
  session.totalCostUsd += Number(event.cost_usd) || 0;
}

export function computeFunnelMetrics(events = [], {
  range = "7d", preset = "all", traffic = "external", now = Date.now(), storageMode = "unconfigured",
} = {}) {
  const meta = windowOf(range, preset, traffic, now);
  const lower = meta.since ? Date.parse(meta.since) : -Infinity;
  const available = new Set();
  const matchingSessions = new Set();
  const devSessions = new Set();
  const devVisitors = new Set();
  const windowRows = [];
  for (const event of events) {
    const time = event.occurred_at instanceof Date ? event.occurred_at.getTime() : Date.parse(event.occurred_at);
    if (!Number.isFinite(time) || time < lower || time > now || !event.session_id) continue;
    if (!own(CLIENT_STAGES, event.event_name) && !own(SERVER_RESULTS, event.event_name)) continue;
    if (eventIsDeveloper(event)) {
      devSessions.add(event.session_id);
      if (event.visitor_id) devVisitors.add(event.visitor_id);
    }
    windowRows.push({ event, eventPreset: presetOf(event.preset_id), time });
  }

  const allSessionIds = new Set();
  const developerSessionIds = new Set();
  let developerEventCount = 0;
  const trafficRows = [];
  for (const row of windowRows) {
    const isDev = devSessions.has(row.event.session_id) || (row.event.visitor_id && devVisitors.has(row.event.visitor_id));
    const rowTraffic = isDev ? "developer" : "external";
    allSessionIds.add(row.event.session_id);
    if (isDev) {
      developerSessionIds.add(row.event.session_id);
      developerEventCount += 1;
    }
    if (meta.traffic !== "all" && rowTraffic !== meta.traffic) continue;
    if (row.eventPreset) available.add(row.eventPreset);
    if (meta.preset === row.eventPreset) matchingSessions.add(row.event.session_id);
    trafficRows.push({ ...row, rowTraffic });
  }

  const trafficCounts = {
    allSessions: allSessionIds.size,
    externalSessions: allSessionIds.size - developerSessionIds.size,
    developerSessions: developerSessionIds.size,
    allEvents: windowRows.length,
    externalEvents: windowRows.length - developerEventCount,
    developerEvents: developerEventCount,
  };

  // Keep the matching sessions' marketing events with a preset slice.
  const scoped = (meta.preset === "all" ? trafficRows : trafficRows.filter(({ event, eventPreset }) =>
    eventPreset === meta.preset || (!eventPreset && event.funnel_stage === 0 && matchingSessions.has(event.session_id))
  )).sort(compareOccurrence);

  const sessions = new Map();
  const stageCounts = STAGES.map(() => ({}));
  const gateSamples = Object.fromEntries(Object.keys(GATES).map((gate) => [gate, { count: 0, sum: 0, passes: 0, confirms: 0 }]));
  const cardCounts = Object.fromEntries(Object.keys(CARDS).map((card) => [card, { opens: 0, confirms: 0 }]));
  const endpoints = Object.fromEntries(ENDPOINTS.map((endpoint) => [endpoint, { calls: 0, failures: 0, costs: 0, latency: [] }]));
  const approvalBreakdown = { ...approvalCounts(), byPreset: [] };
  const approvalByPreset = new Map();
  const daily = new Map();

  for (const { event, time, rowTraffic } of scoped) {
    const stage = integer(event.funnel_stage, 0, 6) ?? 0;
    const name = event.event_name;
    const props = event.properties ?? {};
    const session = sessions.get(event.session_id) ?? newSession(event, time, rowTraffic);
    addSessionEvent(session, event, time, stage);
    sessions.set(event.session_id, session);
    countInto(stageCounts[stage], name);

    const date = day(time);
    const bucket = daily.get(date) ?? { sessions: new Set(), workspace: new Set(), evals: 0, handoffExports: 0 };
    bucket.sessions.add(event.session_id);
    if (stage >= 1) bucket.workspace.add(event.session_id);
    daily.set(date, bucket);

    const serverResult = event.source === "server" ? SERVER_RESULTS[name] : null;
    if (serverResult) {
      const api = endpoints[serverResult.endpoint];
      api.calls += 1;
      if (!event.success) api.failures += 1;
      const ms = finite(event.latency_ms, 0, 900_000);
      if (ms !== null) api.latency.push(ms);
      api.costs += Number(event.cost_usd) || 0;
      if (serverResult.endpoint === "evaluate") bucket.evals += 1;
      if (name === "handoff_pack_exported") bucket.handoffExports += 1;
    }
    if (name === "eval_completed" && event.success) {
      for (const [gate, stats] of Object.entries(gateSamples)) {
        const score = finite(props.gates?.[gate], 0, 1);
        if (score === null) continue;
        stats.count += 1;
        stats.sum += score;
        if (score >= GATE_PASS_THRESHOLD) stats.passes += 1;
      }
    }
    if (name === "card_opened" && own(CARDS, event.card_kind)) cardCounts[event.card_kind].opens += 1;
    if (name === "card_confirmed") {
      if (own(CARDS, event.card_kind)) cardCounts[event.card_kind].confirms += 1;
      if (own(GATES, event.gate_key)) gateSamples[event.gate_key].confirms += 1;
    }
    const approvalCounter = name === "approval_decision"
      ? pick(props.decision, ["approved", "rejected"]) : APPROVAL_COUNTERS[name];
    if (approvalCounter) {
      approvalBreakdown[approvalCounter] += 1;
      const id = APPROVAL_PRESETS.has(props.approvalPreset) ? props.approvalPreset : "unspecified";
      const counts = approvalByPreset.get(id) ?? { presetId: id, ...approvalCounts() };
      counts[approvalCounter] += 1;
      approvalByPreset.set(id, counts);
    }
  }

  const sessionList = Array.from(sessions.values());
  const total = sessions.size;
  const sessionReachedStage = (session, stage) => {
    if (stage <= 3) return session.furthestStage >= stage;
    const converged = session.stages[4] !== null;
    if (stage === 4) return converged;
    return converged && session.furthestStage >= stage;
  };
  const reached = STAGES.map((_, stage) => sessionList.filter((session) => sessionReachedStage(session, stage)).length);
  const funnel = STAGES.map(([key, label, subtitle], stage) => {
    const count = reached[stage];
    const previousCount = stage === 0 ? total : reached[stage - 1];
    const durations = stage === 0 ? [] : sessionList.flatMap((session) => {
      if (!sessionReachedStage(session, stage)) return [];
      const previous = session.stages[stage - 1];
      const current = session.stages[stage];
      return previous !== null && current !== null && current >= previous ? [(current - previous) / 1000] : [];
    }).sort((a, b) => a - b);
    return {
      stage, key, label, subtitle, sessions: count,
      pctOfTotal: countPct(count, total),
      stepConversionPct: countPct(count, previousCount),
      dropOffPct: countPct(previousCount - count, previousCount),
      medianSecondsFromPrev: durations.length ? percentile(durations, 0.5) : null,
      eventCounts: stageCounts[stage],
    };
  });

  const gates = Object.entries(GATES).map(([gate, label]) => {
    const { count, sum, passes, confirms } = gateSamples[gate];
    return {
      gate, label, evalSamples: count, avgProbability: count ? rounded(sum / count, 4) : 0,
      passRatePct: countPct(passes, count), confirmCount: confirms,
    };
  });
  const cards = Object.entries(CARDS).map(([cardKind, label]) => {
    const { opens, confirms } = cardCounts[cardKind];
    return { cardKind, label, opens, confirms, confirmRatePct: countPct(Math.min(confirms, opens), opens) };
  });
  const apiPerformance = ENDPOINTS.map((endpoint) => {
    const { calls, failures, costs, latency } = endpoints[endpoint];
    latency.sort((a, b) => a - b);
    return {
      endpoint, calls, successRatePct: countPct(calls - failures, calls),
      p50LatencyMs: percentile(latency, 0.5), p95LatencyMs: percentile(latency, 0.95),
      totalCostUsd: rounded(costs, 6),
    };
  });

  const dailyTrend = [];
  const firstTime = meta.since ? Date.parse(meta.since) : scoped[0]?.time;
  if (firstTime !== undefined) {
    for (let date = Date.parse(day(firstTime)); date <= now; date += RANGE_MS["24h"]) {
      const key = day(date);
      const bucket = daily.get(key);
      dailyTrend.push({
        date: key, sessions: bucket?.sessions.size ?? 0, workspaceSessions: bucket?.workspace.size ?? 0,
        evals: bucket?.evals ?? 0, handoffExports: bucket?.handoffExports ?? 0,
      });
    }
  }

  const recentSessions = Array.from(sessions.entries())
    .sort(([, a], [, b]) => b.lastSeenAt - a.lastSeenAt)
    .slice(0, 25)
    .map(([id, session]) => ({
      sessionId: displaySessionId(id),
      trafficClass: session.trafficClass,
      firstSeenAt: new Date(session.firstSeenAt).toISOString(),
      lastSeenAt: new Date(session.lastSeenAt).toISOString(),
      furthestStage: session.furthestStage,
      initialPresetId: session.initialPresetId,
      lastPresetId: session.lastPresetId,
      maxGatesPassed: session.maxGatesPassed,
      evalCount: session.evalCount,
      cardConfirmCount: session.cardConfirmCount,
      totalCostUsd: rounded(session.totalCostUsd, 6),
    }));
  const recentEvents = scoped.slice(-40).reverse().map(({ event, time, rowTraffic }) => ({
    occurredAt: new Date(time).toISOString(),
    sessionId: displaySessionId(event.session_id),
    trafficClass: rowTraffic,
    eventName: event.event_name,
    source: event.source,
    stage: event.funnel_stage,
    presetId: event.preset_id,
    gateKey: event.gate_key,
    cardKind: event.card_kind,
    latencyMs: event.latency_ms,
    success: event.success,
  }));

  approvalBreakdown.byPreset = Array.from(approvalByPreset.values()).sort((a, b) => b.requested - a.requested || a.presetId.localeCompare(b.presetId));
  const allGates = reached[4];
  const totalCalls = apiPerformance.reduce((sum, endpoint) => sum + endpoint.calls, 0);
  const failures = Object.values(endpoints).reduce((sum, endpoint) => sum + endpoint.failures, 0);
  const evalLatency = endpoints.evaluate.latency;
  return {
    meta: {
      ...meta,
      supabaseConnected: storageMode !== "unconfigured",
      storageMode,
      totalEvents: scoped.length,
      totalSessions: total,
      availablePresets: Array.from(available).sort(),
      trafficCounts,
    },
    kpis: {
      uniqueSessions: total,
      uniqueVisitors: new Set(sessionList.map((session) => session.visitorId)).size,
      workspaceSessions: reached[1], workspaceActivationRate: countPct(reached[1], total),
      intakeSessions: reached[2], evalSessions: reached[3],
      allGatesSessions: allGates, allGatesRate: countPct(allGates, reached[3]),
      approvalSessions: reached[5], handoffSessions: reached[6], handoffConversionRate: countPct(reached[6], total),
      totalEvals: endpoints.evaluate.calls,
      avgEvalLatencyMs: evalLatency.length ? rounded(evalLatency.reduce((sum, ms) => sum + ms, 0) / evalLatency.length, 2) : 0,
      p95EvalLatencyMs: percentile(evalLatency, 0.95),
      totalCostUsd: rounded(Object.values(endpoints).reduce((sum, endpoint) => sum + endpoint.costs, 0), 6),
      apiErrorRate: countPct(failures, totalCalls),
    },
    funnel, gates, cards, approvalBreakdown, apiPerformance, dailyTrend, recentSessions, recentEvents,
  };
}

export async function queryFunnelDashboard({ range = "7d", preset = "all", traffic = "external" } = {}) {
  const now = Date.now();
  const { since, generatedAt } = windowOf(range, preset, traffic, now);
  const { data, storageMode } = await withDeadline(15_000, (signal) => withStorage(
    async (client) => {
      const events = [];
      let cursor = 0;
      while (true) {
        let query = client.from("telemetry_events").select(EVENT_COLUMNS)
          .gt("id", cursor).lte("occurred_at", generatedAt).order("id").limit(500);
        if (since) query = query.gte("occurred_at", since);
        const { data: page, error } = await query.abortSignal(signal);
        if (error) throw error;
        if (!page.length) return events;
        events.push(...page);
        const next = page.at(-1).id;
        if (next <= cursor) throw new Error("Telemetry pagination failed");
        cursor = next;
      }
    },
    async (pool) => {
      const { rows } = await pool.query(
        `SELECT ${EVENT_COLUMNS} FROM public.telemetry_events
         WHERE occurred_at <= $1 AND ($2::timestamptz IS NULL OR occurred_at >= $2)`,
        [generatedAt, since],
      );
      return rows;
    },
    signal,
  ));
  return computeFunnelMetrics(data ?? [], { range, preset, traffic, now, storageMode });
}
