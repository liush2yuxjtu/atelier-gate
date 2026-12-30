import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import pg from "pg";
import { loadConfigFromFile } from "vite";
import { call, clearLiveConfig, CONFIRMED_GARMENT, PIXEL_PNG } from "./fixtures.mjs";

clearLiveConfig();
const scratch = await mkdtemp(join(tmpdir(), "atelier-gate-runtime-"));
process.env.ATELIER_GATE_DATA_DIR = scratch;
after(() => rm(scratch, { recursive: true, force: true }));
const { default: health } = await import("../../../../api/health.mjs");
const { default: generate } = await import("../../../../api/generate-approval-image.mjs");
const { TMP_CODEX_AUTH_CACHE, TMP_GENERATED_DIR } = await import("../../../../server/images.mjs");
const { getOAuthHealthMeta, resolvePiCodexOAuth } = await import("../../../../server/core.mjs");
const { saveHandoffPackToStore } = await import("../../../../server/handoffStore.mjs");
const { closeOAuthStorePool, withOAuthRefreshLock } = await import("../../../../server/oauthStore.mjs");
const { verifyCodexTokenMinimal } = await import("../../../../scripts/sync-codex-oauth.mjs");

test("isolated runtime ignores disk OAuth, split credentials and configured providers", async (t) => {
  t.after(() => clearLiveConfig());
  const fake = { access: "fixture-cache-access", refresh: "fixture-refresh", expires: 4_000_000_000_000 };
  await writeFile(TMP_CODEX_AUTH_CACHE, JSON.stringify(fake));
  process.env.ATELIER_GATE_ISOLATED = "1";
  process.env.PI_CODEX_ACCESS_TOKEN = "fixture-split-access";
  process.env.PI_CODEX_EXPIRES = String(fake.expires);
  process.env.AI_GATEWAY_API_KEY = "fixture-gateway";
  process.env.SUPABASE_URL = "https://fixture.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-only";
  process.env.POSTGRES_URL = "postgres://fixture.invalid/database";
  assert.equal(await resolvePiCodexOAuth(), null);
  const { body } = await call(health, { method: "GET" });
  assert.equal(body.codexImageGenConfigured, false);
  assert.equal(body.gatewayConfigured, false);
  assert.equal(body.telemetryConfigured, false);
  assert.equal(body.codexOAuthPhase, "unconfigured");
  assert.equal((await call(generate, { body: { garment: CONFIRMED_GARMENT } })).code, 503);
  await rm(TMP_CODEX_AUTH_CACHE);
});

test("a cold start shares one OAuth refresh with a deadline", async (t) => {
  t.after(() => { delete process.env.PI_CODEX_OAUTH_JSON; });
  process.env.PI_CODEX_OAUTH_JSON = JSON.stringify({
    access: "fixture-expiring", refresh: "fixture-refresh", expires: Date.now() + 10_000,
  });
  let fetches = 0;
  t.mock.method(globalThis, "fetch", async (url, request) => {
    assert.equal(new URL(url).pathname, "/oauth/token");
    assert.ok(request.signal instanceof AbortSignal);
    fetches++;
    return Response.json({ access_token: "fixture-refreshed", refresh_token: "fixture-next", expires_in: 3600 });
  });
  const replies = await Promise.all(Array.from({ length: 12 }, () => resolvePiCodexOAuth()));
  assert.equal(fetches, 1);
  assert.ok(replies.every((credential) => credential.access === "fixture-refreshed"));
  assert.equal(getOAuthHealthMeta().phase, "valid");
});

test("OAuth probe requires a successful SSE terminal event", async (t) => {
  let sse = 'event: response.failed\r\ndata: {"response":\r\ndata: {"status":"failed"}}\r\n\r\n';
  t.mock.method(globalThis, "fetch", async () => new Response(sse));
  const credential = { access: "fixture", accountId: "fixture-account" };
  await assert.rejects(verifyCodexTokenMinimal(credential), /response.failed/);
  sse = 'data: {"type":"response.created"}\n\n';
  await assert.rejects(verifyCodexTokenMinimal(credential), /without a completed response/);
  sse = 'data: {"type":"response.completed","response":{"status":"completed"}}\n\n';
  assert.deepEqual(await verifyCodexTokenMinimal(credential), { status: 200, receivedSse: true });
});

test("approval generation rejects bad raster bytes before writing and accepts valid bytes from the same provider", async (t) => {
  process.env.PI_CODEX_OAUTH_JSON = JSON.stringify({ access: "fixture-rendering", expires: 4_000_000_000_000 });
  t.after(() => { delete process.env.PI_CODEX_OAUTH_JSON; });
  let output = "%%%%";
  t.mock.method(globalThis, "fetch", async (url, request) => {
    assert.equal(new URL(url).pathname, "/backend-api/codex/responses");
    assert.ok(JSON.parse(request.body).input[0].content.some((item) => item.type === "input_image"));
    return new Response("data: " + JSON.stringify({
      type: "response.output_item.done", item: { type: "image_generation_call", result: output, output_format: "png" },
    }) + "\n\n");
  });
  const payload = { body: { garment: CONFIRMED_GARMENT, presetId: "final_signoff" } };
  for (output of ["%%%%", "aGk=", "iVBORw0KGgo="]) {
    const invalid = await call(generate, payload);
    assert.equal(invalid.code, 500);
    assert.match(invalid.body.error, /invalid raster image bytes/);
    const files = await readdir(TMP_GENERATED_DIR).catch((error) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    assert.deepEqual(files, []);
  }
  output = PIXEL_PNG;
  const valid = await call(generate, payload);
  assert.equal(valid.code, 200, JSON.stringify(valid.body));
  assert.equal(valid.body.status, "pending");
  assert.equal(valid.body.mime, "image/png");
  assert.equal((await readdir(TMP_GENERATED_DIR)).length, 1);
});

test("Postgres idle disconnects are handled and refresh requires the configured DB lock", async (t) => {
  const instances = [];
  const queries = [];
  const releases = [];
  let refuseLock = false;
  class PoolFixture extends EventEmitter {
    constructor() {
      super();
      instances.push(this);
    }
    async connect() {
      return {
        query: async (text) => {
          queries.push(text);
          if (refuseLock && text.includes("pg_advisory_xact_lock")) throw new Error("fixture lock timeout");
          return { rows: [], rowCount: 1 };
        },
        release: (discard) => releases.push(discard),
      };
    }
    async end() {}
  }
  t.mock.method(console, "error", () => {});
  const originalPool = pg.Pool;
  pg.Pool = PoolFixture;
  process.env.POSTGRES_URL = "postgres://fixture.invalid/db";
  t.after(async () => {
    delete process.env.POSTGRES_URL;
    pg.Pool = originalPool;
    await closeOAuthStorePool();
  });
  assert.equal(await saveHandoffPackToStore({ packId: "fixture", zipBuffer: Buffer.alloc(0), galleryHtml: "" }), true);
  assert.match(queries.find((query) => query.includes("INSERT INTO public.handoff_packs")), /ON CONFLICT \(pack_id\) DO NOTHING/);
  assert.equal(await withOAuthRefreshLock("fixture", async ({ locked }) => locked), true);
  assert.equal(instances.length, 2);
  for (const pool of instances) {
    assert.doesNotThrow(() => pool.emit("error", new Error("fixture idle disconnect")));
  }
  refuseLock = true;
  let refreshRan = false;
  await assert.rejects(withOAuthRefreshLock("fixture", () => { refreshRan = true; }), /fixture lock timeout/);
  assert.equal(refreshRan, false);
  assert.ok(queries.includes("SET LOCAL lock_timeout = '5s'"));
  assert.equal(queries.at(-1), "ROLLBACK");
  assert.equal(releases.at(-1), false);
});

test("Vite dev proxy uses the same API port as Local Studio", async (t) => {
  const { resolveLocalApiPort } = await import("../../../../server/localStudioConfig.mjs");
  const previous = process.env.ATELIER_GATE_API_PORT;
  t.after(() => {
    if (previous === undefined) delete process.env.ATELIER_GATE_API_PORT;
    else process.env.ATELIER_GATE_API_PORT = previous;
  });
  for (const port of [undefined, "3189"]) {
    if (port === undefined) delete process.env.ATELIER_GATE_API_PORT;
    else process.env.ATELIER_GATE_API_PORT = port;
    const config = await loadConfigFromFile({ command: "serve", mode: "development" });
    assert.equal(config.config.server.proxy["/api"].target, "http://127.0.0.1:" + resolveLocalApiPort());
  }
});

test("site assembly publishes only its public inputs and rejects private output", async () => {
  const root = await mkdtemp(join(scratch, "assembly-"));
  const folders = [
    "dist/app", "dist/.agents", "site/.agents", "site/i18n/.agents", "site/blog",
    "site/changelog", "site/compare", "site/posters", "site/videos", "public/samples/.agents",
  ];
  await Promise.all(folders.map((folder) => mkdir(join(root, folder), { recursive: true })));
  const publicFiles = ["index.html", "telemetry.js", "preset-ids.js", "favicon.ico", "favicon.png",
    "apple-touch-icon.png", "llms.txt", "robots.txt", "sitemap.xml", "styles.css", "changelog.js"];
  const privateFiles = ["dist/.agents/old.md", "site/.agents/verify.md", "site/i18n/.agents/verify.md",
    "site/other-internal-file.md", "public/samples/.agents/verify.md"];
  await Promise.all([
    ...publicFiles.map((file) => writeFile(join(root, "site", file), file)),
    ...privateFiles.map((file) => writeFile(join(root, file), file)),
    writeFile(join(root, "dist/app/index.html"), "SPA"),
    writeFile(join(root, "public/samples/photo.jpg"), "image fixture"),
  ]);
  await symlink(join(root, "site/other-internal-file.md"), join(root, "site/i18n/internal-link.md"));
  const assemble = () => spawnSync(process.execPath, [resolve("scripts/assemble-site.mjs")], {
    cwd: root, encoding: "utf8", timeout: 4_000,
  });
  const success = assemble();
  assert.equal(success.status, 0, success.stderr);
  const output = await readdir(join(root, "dist"), { recursive: true });
  assert.ok(output.includes("app/index.html") && output.includes("samples/photo.jpg") && output.includes("index.html"));
  assert.ok(output.every((path) => !path.includes(".agents") && !path.includes("internal")));
  await mkdir(join(root, "dist/app/.agents"));
  const blocked = assemble();
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /Non-public entry in site output/);
});

test("local OAuth hydrator prefers fresh credentials, strips shared refresh tokens, and respects isolation", async () => {
  const { hydrateLocalCodexOAuth } = await import("../../../../server/localOAuth.mjs");
  const fakeHome = await mkdtemp(join(scratch, "oauth-home-"));
  const futureExp = Math.floor((Date.now() + 3_600_000) / 1000);
  const fakeJwt = [
    Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url"),
    Buffer.from(JSON.stringify({ exp: futureExp, "https://api.openai.com/auth": { chatgpt_account_id: "acct_fixture" } })).toString("base64url"),
    "sig",
  ].join(".");
  await mkdir(join(fakeHome, ".pi", "agent"), { recursive: true });
  await writeFile(join(fakeHome, ".pi", "agent", "auth.json"), JSON.stringify({
    "openai-codex": { access: fakeJwt, refresh: "pi-secret-refresh", expires: futureExp * 1000, accountId: "acct_pi" },
  }));

  const isolatedEnv = { ATELIER_GATE_ISOLATED: "1" };
  assert.equal(hydrateLocalCodexOAuth({ env: isolatedEnv, homeDir: fakeHome, readKeychain: () => null }).hydrated, false);
  assert.equal(isolatedEnv.PI_CODEX_OAUTH_JSON, undefined);

  const piEnv = {};
  const expiredKeychain = () => ({ "openai-codex": { access: "old", refresh: "kc-refresh", expires: Date.now() - 10_000 } });
  const piResult = hydrateLocalCodexOAuth({ env: piEnv, homeDir: fakeHome, readKeychain: expiredKeychain });
  assert.equal(piResult.hydrated, true);
  assert.equal(piResult.source, "pi-agent-readonly");
  const hydratedPi = JSON.parse(piEnv.PI_CODEX_OAUTH_JSON)["openai-codex"];
  assert.equal(hydratedPi.access, fakeJwt);
  assert.equal(hydratedPi.refresh, "");
  assert.equal(hydratedPi.accountId, "acct_pi");

  const kcEnv = {};
  const freshKeychain = () => ({ "openai-codex": { access: fakeJwt, refresh: "kc-refresh", expires: futureExp * 1000, accountId: "acct_kc" } });
  const kcResult = hydrateLocalCodexOAuth({ env: kcEnv, homeDir: fakeHome, readKeychain: freshKeychain });
  assert.equal(kcResult.source, "keychain");
  assert.equal(JSON.parse(kcEnv.PI_CODEX_OAUTH_JSON)["openai-codex"].refresh, "kc-refresh");

  await rm(join(fakeHome, ".pi", "agent", "auth.json"));
  await mkdir(join(fakeHome, ".codex"), { recursive: true });
  await writeFile(join(fakeHome, ".codex", "auth.json"), JSON.stringify({
    tokens: { access_token: fakeJwt, refresh_token: "codex-secret-refresh" },
  }));
  const codexEnv = {};
  const codexResult = hydrateLocalCodexOAuth({ env: codexEnv, homeDir: fakeHome, readKeychain: expiredKeychain });
  assert.equal(codexResult.source, "codex-cli-readonly");
  assert.equal(JSON.parse(codexEnv.PI_CODEX_OAUTH_JSON)["openai-codex"].refresh, "");
  assert.equal(JSON.parse(codexEnv.PI_CODEX_OAUTH_JSON)["openai-codex"].accountId, "acct_fixture");
});
