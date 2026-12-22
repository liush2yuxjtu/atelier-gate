import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { test } from "node:test";

// Keep verification independent of any deployment credentials inherited by the shell.
for (const key of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "POSTGRES_URL", "POSTGRES_URL_NON_POOLING"]) {
  delete process.env[key];
}

const {
  TELEMETRY_SCHEMA_SQL,
  classifyRequestTraffic,
  computeFunnelMetrics,
  ingestTelemetryBatch,
  isAutomatedUserAgent,
  isPreviewHost,
  isTelemetryConfigured,
  recordServerTelemetry,
  requestTelemetryIdentity,
  sanitizeEvent,
} = await import("../server/telemetry.mjs");
const { default: ingest } = await import("../api/telemetry/ingest.mjs");
const { default: funnel } = await import("../api/telemetry/funnel.mjs");

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const session = id(1);
const visitor = id(2);
const now = Date.parse("2026-12-07T13:00:00Z");
const base = now - 600_000;
const gates = Object.fromEntries(
  ["views", "color", "fabric", "trim", "sleeve", "silhouette", "closure", "pattern"].map((gate) => [gate, 0.72]),
);

function entry(n, eventName, offset, payload = {}, source = "client") {
  return sanitizeEvent({
    sessionId: session, visitorId: visitor, eventUid: id(10 + n), eventName,
    occurredAt: base + offset * 1_000, ...payload,
  }, { now, source });
}

function response() {
  return {
    statusCode: null,
    headers: {},
    data: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(data) { this.data = data; return this; },
    end() { return this; },
  };
}

async function call(handler, request) {
  const res = response();
  await handler(request, res);
  return res;
}

process.env.TELEMETRY_ADMIN_TOKEN = "telemetry-verifier-fixture";
const FUNNEL_HEADERS = { host: "atelier-gate.vercel.app", authorization: "Bearer telemetry-verifier-fixture" };
const getFunnel = (request = {}) => call(funnel, { method: "GET", headers: FUNNEL_HEADERS, ...request });

const POST = { method: "POST", headers: { "content-type": "application/json" } };

test("migration SQL and bootstrap SQL match byte for byte", async () => {
  const migration = await readFile(new URL("../supabase/migrations/001_telemetry.sql", import.meta.url), "utf8");
  assert.equal(TELEMETRY_SCHEMA_SQL, migration);
});

test("sanitization rejects forged results and removes unstructured personal and media data", () => {
  const media = "data:image/png;base64,ZmFrZS10ZXN0LWltYWdl";
  assert.equal(entry(1, "constructor", 0), null);
  assert.equal(entry(1, "eval_completed", 0, { source: "server" }), null);
  assert.equal(entry(1, "app_session_start", 0, { sessionId: "203.0.113.4" }), null);

  const event = entry(1, "app_session_start", 0, {
    pagePath: "/app?email=alice@example.invalid#private",
    referrer: "https://alice-private.github.com/email/alice@example.invalid?image=123",
    userAgent: "Mozilla/5.0 (Macintosh) Chrome/142.0.0.0 alice@example.invalid",
    utmSource: "newsletter", utmMedium: "alice@example.invalid",
    utmCampaign: "short_code_123", source: "server",
    presetId: "custom-1796644800000", projectId: "custom-1796644800000",
    funnelStage: 6, costUsd: 123, latencyMs: 123, success: false,
    properties: { ip: "203.0.113.4", userName: "Alice", image: media, message: media },
  });
  assert.equal(event.page_path, "/app");
  assert.equal(event.referrer, "https://github.com");
  assert.equal(event.user_agent, "Chrome/142 (macOS)");
  assert.equal(event.preset_id, "custom");
  assert.equal(event.project_id, "custom-1796644800000");
  assert.equal(event.utm_source, "newsletter");
  assert.equal(event.utm_medium, null);
  assert.equal(event.utm_campaign, null);
  assert.equal(event.source, "client");
  assert.equal(event.funnel_stage, 1);
  assert.equal(event.success, true);
  assert.equal(event.cost_usd, null);
  assert.equal(event.latency_ms, null);
  assert.deepEqual(event.properties, {});
  assert.doesNotMatch(JSON.stringify(event), /alice|203\.0\.113|data:image|short_code_123/i);

  const unknownRef = entry(6, "site_page_view", 0, {
    referrer: "https://unregistered.example.invalid/path",
    utmSource: "alice42", utmMedium: "email", utmCampaign: "v7_release",
  });
  assert.equal(unknownRef.referrer, null);
  assert.equal(unknownRef.utm_source, null);
  assert.equal(unknownRef.utm_medium, "email");
  assert.equal(unknownRef.utm_campaign, "v7_release");

  const ip = entry(2, "site_page_view", 0, { referrer: "http://[2001:db8::1]/", pagePath: "/users/alice" });
  assert.equal(ip.referrer, null);
  assert.equal(ip.page_path, null);
  const approval = entry(3, "approval_decision", 0, {
    properties: { approvalPreset: "missing_back", decision: "approved", revisionNote: media },
  });
  assert.deepEqual(approval.properties, { approvalPreset: "missing_back", decision: "approved" });
  for (const approvalPreset of [
    "front_closure_macro", "side_closure_macro", "back_closure_macro",
    "collar_shoulder_zoom", "back_neck_hairup_zoom",
  ]) {
    const macro = entry(3, "approval_image_requested", 0, {
      properties: { approvalPreset },
    });
    assert.equal(macro.properties.approvalPreset, approvalPreset);
  }
  const scored = entry(4, "eval_completed", 0, {
    properties: { gates: { views: 0.72, fabric: Infinity, closure: "-5", extra: media }, gatesPassed: 8 },
  }, "server");
  assert.deepEqual(scored.properties, { gates: { views: 0.72 }, gatesPassed: 1 });
  assert.equal(entry(5, "asset_upload_photo", 0, { occurredAt: now + 86_400_000 }).occurred_at, new Date(now).toISOString());
});

test("funnel metrics preserve attribution, stable counts, timestamps and finite rates", () => {
  const first = { presetId: "draped-maxi" };
  const second = { presetId: "ivory-corset", sessionId: id(3) };
  const sameSessionOtherPreset = { presetId: "ivory-corset" };
  const rows = [
    entry(1, "site_page_view", 0),
    entry(2, "app_session_start", 10, first),
    entry(3, "project_preset_select", 20, first),
    entry(4, "eval_completed", 50, { ...first, latencyMs: 200, costUsd: 0.125, properties: { gates } }, "server"),
    entry(5, "card_opened", 55, { ...first, gateKey: "views", cardKind: "view_pair" }),
    entry(6, "card_confirmed", 60, { ...first, gateKey: "views", cardKind: "view_pair" }),
    entry(7, "approval_card_opened", 90, { ...first, properties: { approvalPreset: "missing_back" } }),
    entry(8, "approval_image_requested", 91, { ...first, properties: { approvalPreset: "missing_back" } }),
    entry(9, "approval_image_failed", 92, { ...first, latencyMs: 1000, properties: { approvalPreset: "missing_back" } }, "server"),
    entry(10, "approval_image_generated", 93, { ...first, latencyMs: 3000, properties: { approvalPreset: "missing_back" } }, "server"),
    entry(11, "approval_decision", 95, { ...first, properties: { approvalPreset: "missing_back", decision: "approved" } }),
    entry(12, "handoff_pack_exported", 110, { ...sameSessionOtherPreset, latencyMs: 50 }, "server"),
    entry(13, "site_page_view", 1, { sessionId: id(3) }),
    entry(14, "app_session_start", 11, second),
    entry(15, "eval_failed", 50, { ...second, latencyMs: 100 }, "server"),
    entry(16, "site_page_view", 80, { sessionId: id(4), visitorId: id(5) }),
  ].reverse();

  const stats = computeFunnelMetrics(rows, { now, range: "24h", storageMode: "supabase-rest" });
  assert.equal(stats.kpis.uniqueSessions, 3);
  assert.equal(stats.kpis.uniqueVisitors, 2);
  assert.equal(stats.kpis.workspaceActivationRate, 66.67);
  assert.equal(stats.kpis.totalEvals, 2);
  assert.equal(stats.kpis.avgEvalLatencyMs, 150);
  assert.equal(stats.kpis.p95EvalLatencyMs, 195);
  assert.equal(stats.kpis.allGatesSessions, 1);
  assert.equal(stats.kpis.apiErrorRate, 40);
  assert.equal(stats.kpis.totalCostUsd, 0.125);
  assert.deepEqual(stats.funnel.map((stage) => stage.sessions), [3, 2, 2, 2, 1, 1, 1]);
  assert.equal(stats.funnel[1].medianSecondsFromPrev, 10);
  assert.equal(stats.funnel[4].medianSecondsFromPrev, 0);
  assert.equal(stats.funnel[2].medianSecondsFromPrev, 10);
  assert.equal(stats.gates.length, 8);
  assert.equal(stats.gates[0].passRatePct, 100);
  assert.equal(stats.gates[0].confirmCount, 1);
  assert.equal(stats.cards.length, 15);
  assert.equal(stats.cards[0].confirmRatePct, 100);
  assert.equal(stats.approvalBreakdown.byPreset[0].presetId, "missing_back");
  assert.equal(stats.approvalBreakdown.approved, 1);
  assert.equal(stats.approvalBreakdown.failed, 1);
  assert.equal(stats.apiPerformance[1].p50LatencyMs, 2000);
  assert.equal(stats.dailyTrend.at(-1).handoffExports, 1);
  assert.equal(stats.recentEvents[0].eventName, "handoff_pack_exported");
  assert.doesNotMatch(JSON.stringify(stats), new RegExp(session));

  const filtered = computeFunnelMetrics(rows, { now, range: "24h", preset: "draped-maxi" });
  assert.equal(filtered.kpis.uniqueSessions, 1);
  assert.equal(filtered.kpis.handoffSessions, 0);
  assert.equal(filtered.funnel[0].eventCounts.site_page_view, 1);
  assert.deepEqual(filtered.meta.availablePresets, ["draped-maxi", "ivory-corset"]);

  const approvalOnly = computeFunnelMetrics([
    entry(20, "app_session_start", 0, { sessionId: id(9), visitorId: id(10), presetId: "draped-maxi" }),
    entry(21, "approval_card_opened", 5, { sessionId: id(9), visitorId: id(10), presetId: "draped-maxi", properties: { approvalPreset: "missing_back" } }),
  ], { now, range: "24h" });
  assert.equal(approvalOnly.kpis.allGatesSessions, 0);
  assert.deepEqual(approvalOnly.funnel.map((stage) => stage.sessions), [1, 1, 1, 1, 0, 0, 0]);
  assert.equal(approvalOnly.funnel[4].stepConversionPct, 0);
  assert.equal(approvalOnly.funnel[5].stepConversionPct, 0);
  assert.equal(approvalOnly.funnel[6].stepConversionPct, 0);
  assert.equal(approvalOnly.approvalBreakdown.opened, 1);

  const empty = computeFunnelMetrics([], { now, range: "invalid" });
  assert.equal(empty.meta.range, "7d");
  assert.equal(empty.kpis.uniqueSessions, 0);
  assert.equal(empty.kpis.allGatesRate, 0);
  assert.equal(empty.funnel[0].stepConversionPct, 0);
  assert.equal(empty.funnel[1].dropOffPct, 0);
  assert.equal(empty.funnel[2].medianSecondsFromPrev, null);
  assert.ok(empty.gates.every((gate) => gate.passRatePct === 0));
  assert.ok(empty.cards.every((card) => card.confirmRatePct === 0));
  assert.ok(empty.apiPerformance.every((api) => api.successRatePct === 0 && api.p95LatencyMs === 0));
  assert.equal(JSON.stringify(empty).includes("Infinity"), false);
});

test("handlers validate methods, body size, content types, and an unconfigured environment", async () => {
  assert.equal(isTelemetryConfigured(), false);
  const cors = await call(ingest, { method: "OPTIONS" });
  assert.equal(cors.statusCode, 204);
  assert.match(cors.headers["access-control-allow-headers"], /X-Atelier-Session-Id, X-Atelier-Visitor-Id/);
  assert.equal((await call(ingest, { method: "PUT" })).statusCode, 405);
  assert.equal((await getFunnel({ method: "PUT" })).statusCode, 405);
  assert.equal((await call(ingest, { ...POST, body: "{" })).statusCode, 400);
  assert.equal((await call(ingest, { ...POST, body: { events: [] } })).statusCode, 400);
  assert.equal((await call(ingest, { ...POST, body: " ".repeat(65_537) })).statusCode, 413);
  assert.equal((await call(ingest, { ...POST, headers: { "content-type": "application/xml" } })).statusCode, 415);
  assert.equal((await call(ingest, { ...POST, body: [entry(1, "site_page_view", 0)] })).statusCode, 503);
  const res = await getFunnel({ url: "/api/telemetry/funnel?range=all&preset=ivory-corset" });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["cache-control"], "no-store");
  assert.equal(res.headers["x-robots-tag"], "noindex, nofollow");
  assert.equal(res.data.meta.range, "all");
  assert.equal(res.data.meta.preset, "ivory-corset");
  assert.equal(res.data.meta.storageMode, "unconfigured");

  const publicBrowser = await call(funnel, {
    method: "GET",
    url: "/api/telemetry/funnel?range=7d",
    headers: {
      host: "atelier-gate.vercel.app",
      "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/152.0.0.0 Safari/537.36",
    },
  });
  assert.equal(publicBrowser.statusCode, 404);
  assert.equal(publicBrowser.headers["x-robots-tag"], "noindex, nofollow");

  const publicCrawler = await call(funnel, {
    method: "GET",
    url: "/api/telemetry/funnel?range=7d",
    headers: {
      host: "atelier-gate.vercel.app",
      "user-agent": "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/158.0.8127.0 Safari/537.36",
    },
  });
  assert.equal(publicCrawler.statusCode, 404);

  for (const headers of [
    { host: "atelier-gate.vercel.app", "x-atelier-dev": "1", "user-agent": "Mozilla/5.0 Chrome/152.0.0.0" },
    { host: "atelier-gate.vercel.app", cookie: "ag_dev=1", "user-agent": "Mozilla/5.0 Chrome/152.0.0.0" },
    { host: "atelier-gate.vercel.app", "user-agent": "curl/8.7.1" },
    { host: "127.0.0.1:3178", "user-agent": "Mozilla/5.0 Chrome/152.0.0.0" },
  ]) {
    const devAllowed = await call(funnel, { method: "GET", url: "/api/telemetry/funnel?range=7d", headers });
    assert.equal(devAllowed.statusCode, 404);
  }
  assert.equal(await recordServerTelemetry({ eventName: "eval_completed" }), false);
});

test("PostgreSQL Date values and REST timestamps preserve subsecond stage timing", () => {
  const rows = [entry(1, "site_page_view", 0.125), entry(2, "app_session_start", 0.625)];
  const rest = computeFunnelMetrics(rows, { now, range: "all" });
  const direct = computeFunnelMetrics(rows.map((row) => ({ ...row, occurred_at: new Date(row.occurred_at) })), { now, range: "all" });
  assert.equal(rest.funnel[1].medianSecondsFromPrev, 0.5);
  assert.deepEqual(direct.funnel, rest.funnel);
  assert.deepEqual(direct.recentEvents, rest.recentEvents);
  assert.deepEqual(direct.recentSessions, rest.recentSessions);
});

test("REST ingest accepts JSON and beacon streams and the dashboard reads every page", async (t) => {
  process.env.SUPABASE_URL = "https://telemetry-fixture.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-value";
  t.after(() => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });
  let getCalls = 0;
  let mode = "normal";
  const stored = [];
  const fakeJson = (value, status = 200) => new Response(JSON.stringify(value), {
    status, headers: { "Content-Type": "application/json" },
  });
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(url.origin, "https://telemetry-fixture.invalid");
    if (mode === "outage") return fakeJson({ code: "42501", message: "fixture storage rejection" }, 403);
    if (mode === "timeout") {
      await new Promise((_, reject) => {
        init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
      });
    }
    if (url.pathname.endsWith("/rpc/ingest_telemetry_batch")) {
      const { p_events: events } = JSON.parse(init.body);
      let inserted = 0;
      for (const event of events) {
        if (stored.some((old) => old.event_uid === event.event_uid)) continue;
        stored.push({ ...event, id: stored.length + 1 });
        inserted += 1;
      }
      return fakeJson(inserted);
    }
    assert.equal(url.pathname, "/rest/v1/telemetry_events");
    const cursor = Number(url.searchParams.get("id").split(".")[1]);
    getCalls += 1;
    return fakeJson(stored.filter((event) => event.id > cursor).slice(0, 2));
  });

  assert.equal(isTelemetryConfigured(), true);
  const packet = { events: [{ eventName: "site_page_view", sessionId: session, visitorId: visitor, eventUid: id(99), pagePath: "/" }] };
  const beacon = Readable.from([Buffer.from(JSON.stringify(packet))]);
  beacon.method = "POST";
  beacon.headers = { "content-type": "text/plain;charset=UTF-8" };
  assert.equal((await call(ingest, beacon)).data.accepted, 1);
  assert.equal((await call(ingest, { ...POST, body: packet })).data.accepted, 0);

  const largeBatch = Array.from({ length: 55 }, (_, i) => ({
    eventName: "app_session_start", eventUid: id(100 + i), presetId: "draped-maxi",
  }));
  const client = await call(ingest, {
    ...POST, headers: { ...POST.headers, "x-atelier-session-id": session, "x-atelier-visitor-id": visitor },
    body: JSON.stringify({ events: largeBatch }),
  });
  assert.deepEqual(client.data, { valid: 50, accepted: 50, received: 50, storageMode: "supabase-rest" });
  assert.equal(await recordServerTelemetry({
    sessionId: session, visitorId: visitor, eventName: "eval_completed",
    presetId: "draped-maxi", properties: { gates },
  }), true);

  const stats = await getFunnel({ query: { range: "7d", preset: "draped-maxi" } });
  assert.equal(stats.statusCode, 200);
  assert.equal(stats.data.meta.storageMode, "supabase-rest");
  assert.equal(stats.data.meta.totalEvents, 52);
  assert.equal(stats.data.kpis.uniqueSessions, 1);
  assert.equal(stats.data.kpis.allGatesSessions, 1);
  assert.equal(stats.data.recentEvents.length, 40);
  assert.ok(getCalls > 25);

  mode = "timeout";
  assert.equal(await recordServerTelemetry({
    sessionId: session, visitorId: visitor, eventName: "eval_failed",
  }, { timeoutMs: 20 }), false);

  mode = "outage";
  assert.equal((await getFunnel()).statusCode, 503);
  assert.equal((await call(ingest, { ...POST, body: packet })).statusCode, 503);
});

test("preview hosts and HeadlessChrome or bots are filtered without writing to storage", async () => {
  assert.equal(isPreviewHost("atelier-gate-22uflb0yw-nyn5255-8475s-projects.vercel.app"), true);
  assert.equal(isPreviewHost("atelier-gate.vercel.app"), false);
  assert.equal(isPreviewHost("atelier-gate.vercel.app", { VERCEL_ENV: "preview" }), true);
  assert.equal(isAutomatedUserAgent("Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/158.0.8127.0 Safari/537.36"), true);
  assert.equal(isAutomatedUserAgent("vercel-favicon/1.0"), true);
  assert.equal(isAutomatedUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/152.0.0.0 Safari/537.36"), false);

  const previewClass = classifyRequestTraffic({
    headers: { host: "atelier-gate-abc123-nyn5255-8475s-projects.vercel.app", "user-agent": "Mozilla/5.0 Chrome/152.0.0.0" },
  });
  assert.equal(previewClass.filteredReason, "preview_host");

  const headlessClass = classifyRequestTraffic({
    headers: { host: "atelier-gate.vercel.app", "user-agent": "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/158.0.8127.0" },
  });
  assert.equal(headlessClass.filteredReason, "automated_ua");

  const packet = { events: [{ eventName: "site_page_view", sessionId: session, visitorId: visitor, eventUid: id(301), pagePath: "/" }] };
  const previewRes = await call(ingest, {
    ...POST,
    headers: { ...POST.headers, host: "atelier-gate-abc123-nyn5255-8475s-projects.vercel.app" },
    body: packet,
  });
  assert.equal(previewRes.statusCode, 200);
  assert.equal(previewRes.headers["x-atelier-traffic"], "filtered");
  assert.equal(previewRes.data.accepted, 0);
  assert.equal(previewRes.data.filtered, 1);
  assert.equal(previewRes.data.filterReason, "preview_host");

  const headlessRes = await call(ingest, {
    ...POST,
    headers: { ...POST.headers, host: "atelier-gate.vercel.app", "user-agent": "HeadlessChrome/158.0.8127.0" },
    body: packet,
  });
  assert.equal(headlessRes.statusCode, 200);
  assert.equal(headlessRes.data.accepted, 0);
  assert.equal(headlessRes.data.filterReason, "automated_ua");

  const eventLevelHeadless = await call(ingest, {
    ...POST,
    headers: { ...POST.headers, host: "atelier-gate.vercel.app" },
    body: {
      events: [{
        eventName: "site_page_view",
        sessionId: session,
        visitorId: visitor,
        eventUid: id(302),
        userAgent: "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/158.0.8127.0 Safari/537.36",
      }],
    },
  });
  assert.equal(eventLevelHeadless.statusCode, 200);
  assert.equal(eventLevelHeadless.data.filterReason, "automated_ua");

  assert.equal(sanitizeEvent({
    sessionId: session, visitorId: visitor, eventName: "site_page_view",
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/158.0.8127.0 Safari/537.36",
  }, { now }), null);
});

test("developer identity claims tag sessions and filter funnel metrics cleanly", async (t) => {
  const headerId = requestTelemetryIdentity({
    headers: { host: "atelier-gate.vercel.app", "x-atelier-dev": "1", "x-atelier-session-id": session, "x-atelier-visitor-id": visitor },
  });
  assert.equal(headerId.developerClaim, true);
  assert.equal(headerId.trafficClass, "developer");

  const cookieId = requestTelemetryIdentity({
    headers: { host: "atelier-gate.vercel.app", cookie: "theme=light; ag_dev=1" },
  });
  assert.equal(cookieId.developerClaim, true);
  assert.equal(cookieId.trafficClass, "developer");

  const t3Id = requestTelemetryIdentity({
    headers: {
      host: "atelier-gate.vercel.app",
      "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) T3CodeBeta/0.1.13 Chrome/152.0.7977.169 Electron/44.10.1 Safari/537.36",
    },
  });
  assert.equal(t3Id.developerClaim, true);
  assert.equal(t3Id.trafficClass, "developer");

  const curlId = requestTelemetryIdentity({
    headers: { host: "atelier-gate.vercel.app", "user-agent": "curl/8.7.1" },
  });
  assert.equal(curlId.developerClaim, true);

  const devEvent = sanitizeEvent({
    sessionId: id(40), visitorId: id(41), eventUid: id(42), eventName: "app_session_start",
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) T3CodeBeta/0.1.13 Chrome/152.0.7977.169 Electron/44.10.1 Safari/537.36",
  }, { now });
  assert.equal(devEvent.traffic_class, "developer");
  assert.equal(devEvent.dev_claim, true);
  assert.equal(devEvent.user_agent, "T3CodeBeta/0 (macOS)");
  assert.deepEqual(devEvent.properties, { trafficClass: "developer", devClaim: true });

  // Propagate developer claim across sessions belonging to the same developer visitor.
  const mixed = [
    entry(50, "site_page_view", 0, { sessionId: id(51), visitorId: id(52) }),
    entry(51, "app_session_start", 20, { sessionId: id(53), visitorId: id(52), developerClaim: true, presetId: "draped-maxi" }),
    entry(52, "site_page_view", 30, { sessionId: id(61), visitorId: id(62) }),
    entry(53, "app_session_start", 40, { sessionId: id(61), visitorId: id(62), presetId: "ivory-corset" }),
  ];

  const externalOnly = computeFunnelMetrics(mixed, { now, range: "24h" });
  assert.equal(externalOnly.meta.traffic, "external");
  assert.equal(externalOnly.kpis.uniqueSessions, 1);
  assert.equal(externalOnly.kpis.uniqueVisitors, 1);
  assert.deepEqual(externalOnly.meta.availablePresets, ["ivory-corset"]);
  assert.deepEqual(externalOnly.meta.trafficCounts, {
    allSessions: 3, externalSessions: 1, developerSessions: 2,
    allEvents: 4, externalEvents: 2, developerEvents: 2,
  });
  assert.equal(externalOnly.recentSessions[0].trafficClass, "external");

  const devOnly = computeFunnelMetrics(mixed, { now, range: "24h", traffic: "developer" });
  assert.equal(devOnly.meta.traffic, "developer");
  assert.equal(devOnly.kpis.uniqueSessions, 2);
  assert.equal(devOnly.kpis.uniqueVisitors, 1);
  assert.deepEqual(devOnly.meta.availablePresets, ["draped-maxi"]);
  assert.equal(devOnly.recentSessions[0].trafficClass, "developer");

  const allTraffic = computeFunnelMetrics(mixed, { now, range: "24h", traffic: "all" });
  assert.equal(allTraffic.kpis.uniqueSessions, 3);
  assert.equal(allTraffic.kpis.uniqueVisitors, 2);

  // Verify ingest + recordServerTelemetry preserve developer claim and skip filtered requests over REST.
  process.env.SUPABASE_URL = "https://telemetry-fixture.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-value";
  t.after(() => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });
  const stored = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.pathname.endsWith("/rpc/ingest_telemetry_batch")) {
      const { p_events: events } = JSON.parse(init.body);
      for (const ev of events) stored.push({ ...ev, id: stored.length + 1 });
      return new Response(JSON.stringify(events.length), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    const cursor = Number(url.searchParams.get("id").split(".")[1]);
    return new Response(JSON.stringify(stored.filter((ev) => ev.id > cursor)), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  });

  const devReqId = requestTelemetryIdentity({
    headers: { host: "atelier-gate.vercel.app", "x-atelier-dev": "1", "x-atelier-session-id": id(70), "x-atelier-visitor-id": id(71) },
  });
  const devBatch = await ingestTelemetryBatch([{ eventName: "site_page_view", eventUid: id(72) }], devReqId);
  assert.equal(devBatch.accepted, 1);
  assert.equal(stored[0].traffic_class, "developer");
  assert.equal(stored[0].dev_claim, true);

  assert.equal(await recordServerTelemetry({
    ...requestTelemetryIdentity({ headers: { host: "atelier-gate-abc-nyn5255-8475s-projects.vercel.app" } }),
    sessionId: id(70), visitorId: id(71), eventName: "eval_completed",
  }), false);
  assert.equal(stored.length, 1);

  assert.equal(await recordServerTelemetry({
    ...devReqId, eventName: "eval_completed", presetId: "draped-maxi", properties: { gates },
  }), true);
  assert.equal(stored.length, 2);
  assert.equal(stored[1].traffic_class, "developer");

  const extFunnel = await getFunnel({ query: { range: "7d" } });
  assert.equal(extFunnel.data.kpis.uniqueSessions, 0);
  assert.equal(extFunnel.data.meta.trafficCounts.developerSessions, 1);

  const devFunnel = await getFunnel({ query: { range: "7d", traffic: "developer" } });
  assert.equal(devFunnel.data.kpis.uniqueSessions, 1);
  assert.equal(devFunnel.data.kpis.allGatesSessions, 1);
});

test("client telemetry helper supports URL developer claim, cookie sync, and preview/HeadlessChrome suppression", async () => {
  const {
    getDeveloperClaim,
    getTelemetryHeaders,
    isAutomatedBrowser,
    isPreviewHost,
    setDeveloperClaim,
    syncDeveloperClaimFromUrl,
  } = await import("../site/telemetry.js");

  assert.equal(isPreviewHost("atelier-gate-pr0icc7vq-nyn5255-8475s-projects.vercel.app"), true);
  assert.equal(isPreviewHost("atelier-gate.vercel.app"), false);
  assert.equal(isPreviewHost("atelier.inkwellnote.com"), false);

  const store = new Map();
  let replacedUrl = null;
  globalThis.window = {
    localStorage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    sessionStorage: {
      getItem: (k) => store.get(`s:${k}`) ?? null,
      setItem: (k, v) => store.set(`s:${k}`, String(v)),
    },
    crypto: globalThis.crypto,
  };
  globalThis.document = { cookie: "" };
  globalThis.location = { hostname: "atelier-gate.vercel.app", protocol: "https:", href: "https://atelier-gate.vercel.app/?dev=1", pathname: "/", search: "?dev=1" };
  globalThis.history = { state: null, replaceState: (_s, _t, u) => { replacedUrl = String(u); } };
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/152.0.0.0 Safari/537.36", webdriver: false },
  });

  try {
    assert.equal(isAutomatedBrowser(), false);
    const claimed = syncDeveloperClaimFromUrl();
    assert.equal(claimed.claimed, true);
    assert.equal(claimed.mode, "manual");
    assert.equal(store.get("ag_dev_claim"), "1");
    assert.match(globalThis.document.cookie, /ag_dev=1/);
    assert.equal(replacedUrl, "https://atelier-gate.vercel.app/");
    assert.equal(getTelemetryHeaders()["X-Atelier-Dev"], "1");

    const cleared = setDeveloperClaim(false);
    assert.equal(cleared.claimed, false);
    assert.equal(getTelemetryHeaders()["X-Atelier-Dev"], undefined);

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { userAgent: "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/158.0.8127.0 Safari/537.36", webdriver: true },
    });
    assert.equal(isAutomatedBrowser(), true);
    assert.equal(getDeveloperClaim().claimed, false);
  } finally {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.location;
    delete globalThis.history;
    if (prevNavigator) Object.defineProperty(globalThis, "navigator", prevNavigator);
  }
});

test("workspace early S1 telemetry flushes app_session_start immediately once with requested preset", async (t) => {
  const { startWorkspaceEarlyTelemetry } = await import("../site/telemetry.js");
  const store = new Map();
  const flushed = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    flushed.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ accepted: 1 }), { status: 200 });
  });

  globalThis.window = {
    localStorage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    sessionStorage: {
      getItem: (k) => store.get(`s:${k}`) ?? null,
      setItem: (k, v) => store.set(`s:${k}`, String(v)),
    },
    crypto: globalThis.crypto,
  };
  globalThis.document = { cookie: "", referrer: "https://atelier-gate.vercel.app/" };
  globalThis.location = {
    hostname: "atelier-gate.vercel.app",
    origin: "https://atelier-gate.vercel.app",
    protocol: "https:",
    href: "https://atelier-gate.vercel.app/app?preset=clo-myz0571",
    pathname: "/app",
    search: "?preset=clo-myz0571",
  };
  globalThis.innerWidth = 1440;
  globalThis.innerHeight = 900;
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/152.0.0.0 Safari/537.36", webdriver: false },
  });

  try {
    assert.equal(startWorkspaceEarlyTelemetry(), true);
    assert.equal(globalThis.window.__agAppSessionStarted, true);
    // Second invocation must deduplicate cleanly.
    assert.equal(startWorkspaceEarlyTelemetry(), false);
    assert.equal(flushed.length, 1);
    assert.equal(flushed[0].url, "/api/telemetry/ingest");
    assert.equal(flushed[0].body.events[0].eventName, "app_session_start");
    assert.equal(flushed[0].body.events[0].presetId, "clo-myz0571");
    assert.equal(flushed[0].body.events[0].pagePath, "/app");
  } finally {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.location;
    delete globalThis.innerWidth;
    delete globalThis.innerHeight;
    if (prevNavigator) Object.defineProperty(globalThis, "navigator", prevNavigator);
  }
});
