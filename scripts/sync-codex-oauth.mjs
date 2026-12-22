#!/usr/bin/env node
/**
 * Dedicated OpenAI Codex OAuth login + Keychain backup + Vercel Production sync
 * for Atelier Gate (deploy/app).
 *
 * Keeps Atelier Gate on its own independent OAuth refresh-token family (never reads
 * or mutates ~/.pi/agent/auth.json or ~/.codex/auth.json) and never prints token
 * secrets to stdout, stderr, or process arguments.
 *
 * Usage:
 *   node scripts/sync-codex-oauth.mjs [--device-code] [--sync-vercel] [--deploy] [--timeout-sec 600]
 *   node scripts/sync-codex-oauth.mjs --from-keychain [--sync-vercel] [--deploy]
 */

import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import http from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { responseEvents } from "../server/responseEvents.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(__dirname, "..");

const CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";
const AUTH_BASE_URL = "https://auth.openai.com";
const AUTHORIZE_URL = `${AUTH_BASE_URL}/oauth/authorize`;
const TOKEN_URL = `${AUTH_BASE_URL}/oauth/token`;
const REDIRECT_URI = "http://localhost:1455/auth/callback";
const DEVICE_USER_CODE_URL = `${AUTH_BASE_URL}/api/accounts/deviceauth/usercode`;
const DEVICE_TOKEN_URL = `${AUTH_BASE_URL}/api/accounts/deviceauth/token`;
const DEVICE_VERIFICATION_URI = `${AUTH_BASE_URL}/codex/device`;
const DEVICE_REDIRECT_URI = `${AUTH_BASE_URL}/deviceauth/callback`;
const CODEX_RESPONSES_URL = "https://chatgpt.com/backend-api/codex/responses";
const SCOPE = "openid profile email offline_access";
const KEYCHAIN_SERVICE = "atelier-gate-pi-codex-oauth";
const KEYCHAIN_ACCOUNT = "production";

const args = new Set(process.argv.slice(2));
const useDeviceCode = args.has("--device-code");
const fromKeychain = args.has("--from-keychain");
const syncVercel = args.has("--sync-vercel");
const runDeploy = args.has("--deploy");
const timeoutIdx = process.argv.indexOf("--timeout-sec");
const timeoutSec =
  timeoutIdx >= 0 && Number(process.argv[timeoutIdx + 1]) > 0
    ? Number(process.argv[timeoutIdx + 1])
    : 600;

function base64url(buf) {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function generatePKCE() {
  const verifier = base64url(randomBytes(32));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

function decodeJwtPayload(token) {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 3) return null;
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function buildCredentialFromTokenJson(json) {
  if (
    !json?.access_token ||
    !json?.refresh_token ||
    typeof json?.expires_in !== "number"
  ) {
    throw new Error("Token response missing required OAuth fields.");
  }
  const payload = decodeJwtPayload(json.access_token);
  const accountId =
    payload?.["https://api.openai.com/auth"]?.chatgpt_account_id || "";
  if (!accountId) {
    throw new Error("Failed to extract chatgpt_account_id from OAuth JWT.");
  }
  const jwtExpMs =
    typeof payload?.exp === "number" ? payload.exp * 1000 : 0;
  const expires = jwtExpMs > 0 ? jwtExpMs : Date.now() + json.expires_in * 1000;
  return {
    type: "oauth",
    access: json.access_token,
    refresh: json.refresh_token,
    expires,
    accountId,
  };
}

function maskAccountId(accountId) {
  const s = String(accountId || "");
  if (s.length <= 10) return "redacted";
  return `${s.slice(0, 6)}...${s.slice(-4)}`;
}

async function exchangeCode(code, verifier, redirectUri) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: CLIENT_ID,
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
    }),
  });
  if (!res.ok) {
    throw new Error(`OAuth token exchange failed with HTTP ${res.status}`);
  }
  return buildCredentialFromTokenJson(await res.json());
}

async function loginViaBrowserPKCE() {
  const { verifier, challenge } = generatePKCE();
  const state = randomBytes(16).toString("hex");
  const authUrl = new URL(AUTHORIZE_URL);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", REDIRECT_URI);
  authUrl.searchParams.set("scope", SCOPE);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("id_token_add_organizations", "true");
  authUrl.searchParams.set("codex_cli_simplified_flow", "true");
  authUrl.searchParams.set("originator", "pi");

  let resolveCode;
  let rejectCode;
  const codePromise = new Promise((res, rej) => {
    resolveCode = res;
    rejectCode = rej;
  });

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1:1455");
    if (reqUrl.pathname !== "/auth/callback") {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const err = reqUrl.searchParams.get("error");
    if (err) {
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<h1>OAuth cancelled or failed.</h1><p>You can close this tab.</p>");
      rejectCode(new Error(`OAuth callback error: ${err}`));
      return;
    }
    const returnedState = reqUrl.searchParams.get("state");
    const code = reqUrl.searchParams.get("code");
    if (returnedState !== state || !code) {
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<h1>Invalid OAuth state or missing code.</h1>");
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(
      "<!doctype html><html><body style='font-family:system-ui;padding:32px'><h2>Atelier Gate OAuth Authorized</h2><p>Dedicated OpenAI Codex session received. You may close this browser tab.</p></body></html>",
    );
    resolveCode(code);
  });

  await new Promise((res, rej) => {
    server.once("error", rej);
    server.listen(1455, "127.0.0.1", res);
  });

  console.log("OAUTH_LISTENER_READY=http://127.0.0.1:1455/auth/callback");
  console.log(`OAUTH_AUTHORIZE_URL=${authUrl.toString()}`);

  const timer = setTimeout(() => {
    rejectCode(new Error(`Timed out after ${timeoutSec}s waiting for OAuth callback.`));
  }, timeoutSec * 1000);

  try {
    const code = await codePromise;
    return await exchangeCode(code, verifier, REDIRECT_URI);
  } finally {
    clearTimeout(timer);
    await new Promise((res) => server.close(() => res()));
  }
}

async function loginViaDeviceCode() {
  const startRes = await fetch(DEVICE_USER_CODE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: CLIENT_ID }),
  });
  if (!startRes.ok) {
    throw new Error(`Device code request failed with HTTP ${startRes.status}`);
  }
  const startJson = await startRes.json();
  const intervalMs = Math.max(2000, (Number(startJson.interval) || 5) * 1000);
  console.log(`OAUTH_DEVICE_URI=${DEVICE_VERIFICATION_URI}`);
  console.log(`OAUTH_DEVICE_CODE=${startJson.user_code}`);

  const deadline = Date.now() + timeoutSec * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, intervalMs));
    const pollRes = await fetch(DEVICE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        device_auth_id: startJson.device_auth_id,
        user_code: startJson.user_code,
      }),
    });
    if (pollRes.ok) {
      const pollJson = await pollRes.json();
      if (pollJson?.authorization_code && pollJson?.code_verifier) {
        return await exchangeCode(
          pollJson.authorization_code,
          pollJson.code_verifier,
          DEVICE_REDIRECT_URI,
        );
      }
      throw new Error("Device auth completed without authorization_code.");
    }
    if (pollRes.status !== 403 && pollRes.status !== 404) {
      const bodyText = await pollRes.text().catch(() => "");
      if (!bodyText.includes("deviceauth_authorization_pending") && !bodyText.includes("slow_down")) {
        throw new Error(`Device auth poll failed with HTTP ${pollRes.status}`);
      }
    }
  }
  throw new Error(`Timed out after ${timeoutSec}s waiting for device code authorization.`);
}

function saveToKeychain(payloadJson) {
  if (process.platform !== "darwin") return false;
  const escaped = payloadJson.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const cmd = `add-generic-password -U -s "${KEYCHAIN_SERVICE}" -a "${KEYCHAIN_ACCOUNT}" -w "${escaped}"\n`;
  const result = spawnSync("security", ["-i"], {
    input: cmd,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(`Keychain save failed (exit ${result.status})`);
  }
  return true;
}

function readFromKeychain() {
  if (process.platform !== "darwin") return null;
  const result = spawnSync(
    "security",
    ["find-generic-password", "-s", KEYCHAIN_SERVICE, "-a", KEYCHAIN_ACCOUNT, "-w"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  if (result.status !== 0) {
    throw new Error(`Keychain readback failed (exit ${result.status})`);
  }
  return JSON.parse(result.stdout.trim());
}

export async function verifyCodexTokenMinimal(cred) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(CODEX_RESPONSES_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cred.access}`,
        "chatgpt-account-id": cred.accountId,
        "OpenAI-Beta": "responses=experimental",
        originator: "pi",
        accept: "text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-6-luna",
        instructions: "Reply with OK.",
        store: false,
        stream: true,
        input: [{ role: "user", content: [{ type: "input_text", text: "ping" }] }],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Codex minimal probe failed: HTTP ${res.status}`);
    }
    let completed = false;
    for (const event of responseEvents(await res.text())) {
      if (["error", "response.failed", "response.incomplete"].includes(event.type)) {
        throw new Error(`Codex minimal probe failed: ${event.type}`);
      }
      if (event.type === "response.completed") {
        completed = event.response?.status == null || event.response.status === "completed";
      }
    }
    if (!completed) throw new Error("Codex minimal probe ended without a completed response");
    return { status: res.status, receivedSse: true };
  } finally {
    clearTimeout(timer);
  }
}

function runVercelCli(cliArgs, stdinText = undefined) {
  let res = spawnSync("vercel", [...cliArgs, "--no-color"], {
    cwd: APP_ROOT,
    env: process.env,
    input: stdinText,
    encoding: "utf8",
    stdio: [stdinText !== undefined ? "pipe" : "ignore", "pipe", "pipe"],
  });
  if (res.status !== 0 && (process.env.HTTPS_PROXY || process.env.HTTP_PROXY)) {
    const cleanEnv = { ...process.env };
    delete cleanEnv.HTTP_PROXY;
    delete cleanEnv.HTTPS_PROXY;
    delete cleanEnv.http_proxy;
    delete cleanEnv.https_proxy;
    res = spawnSync("vercel", [...cliArgs, "--no-color"], {
      cwd: APP_ROOT,
      env: cleanEnv,
      input: stdinText,
      encoding: "utf8",
      stdio: [stdinText !== undefined ? "pipe" : "ignore", "pipe", "pipe"],
    });
  }
  return res;
}

async function main() {
  let wrapped;
  if (fromKeychain) {
    wrapped = readFromKeychain();
    console.log("STEP_1_LOAD_KEYCHAIN=OK");
  } else {
    const cred = useDeviceCode
      ? await loginViaDeviceCode()
      : await loginViaBrowserPKCE();
    wrapped = { "openai-codex": cred };
    saveToKeychain(JSON.stringify(wrapped));
    console.log("STEP_1_KEYCHAIN_SAVED=OK");
  }

  // Step 2: Read back from Keychain and verify identity + expiry metadata (never print secrets).
  const readBack = readFromKeychain();
  const cred = readBack?.["openai-codex"] || readBack;
  if (!cred?.access || !cred?.refresh || !cred?.accountId || !(cred.expires > Date.now())) {
    throw new Error("Keychain readback validation failed: incomplete or expired credential.");
  }
  console.log(
    `STEP_2_KEYCHAIN_READBACK=OK account=${maskAccountId(cred.accountId)} expiresAt=${new Date(cred.expires).toISOString()}`,
  );

  // Step 3 & 4: Minimal upstream probe against Codex responses endpoint.
  const probe = await verifyCodexTokenMinimal(cred);
  console.log(
    `STEP_3_4_MINIMAL_PROBE=OK http=${probe.status} sse=${probe.receivedSse}`,
  );

  if (syncVercel) {
    const payload = JSON.stringify({ "openai-codex": cred });
    const envRes = runVercelCli(
      ["env", "add", "PI_CODEX_OAUTH_JSON", "production", "--sensitive", "--force"],
      payload,
    );
    if (envRes.status !== 0) {
      throw new Error(
        `Vercel env sync failed (exit ${envRes.status}): ${(envRes.stderr || envRes.stdout || "").slice(0, 300)}`,
      );
    }
    console.log("STEP_5_VERCEL_ENV_SYNCED=OK");
  }

  if (runDeploy) {
    const deployRes = runVercelCli(["--prod", "--yes"]);
    if (deployRes.status !== 0) {
      throw new Error(
        `Vercel production deploy failed (exit ${deployRes.status}): ${(deployRes.stderr || deployRes.stdout || "").slice(0, 300)}`,
      );
    }
    const urlLine = (deployRes.stdout || "")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("https://"))
      .pop();
    console.log(`STEP_6_VERCEL_DEPLOY=OK url=${urlLine || "deployed"}`);
  }

  console.log("SYNC_CODEX_OAUTH_DONE");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`SYNC_CODEX_OAUTH_ERROR=${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
