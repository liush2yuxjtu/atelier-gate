import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { OAUTH_REFRESH_WINDOW_MS } from "./machines/oauthMachine.mjs";
import { isIsolatedRuntime } from "./runtime.mjs";

const KEYCHAIN_SERVICE = "atelier-gate-pi-codex-oauth";
const KEYCHAIN_ACCOUNT = "production";

function decodeJwtPayload(token) {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 3) return null;
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function normalizeCandidate(raw, { allowRefresh = false } = {}) {
  if (!raw || typeof raw !== "object") return null;
  const access = typeof raw.access === "string"
    ? raw.access.trim()
    : typeof raw.access_token === "string"
      ? raw.access_token.trim()
      : "";
  if (!access) return null;

  const payload = decodeJwtPayload(access);
  const jwtExp = typeof payload?.exp === "number" && Number.isFinite(payload.exp) ? payload.exp * 1000 : 0;
  const rawExp = typeof raw.expires === "number" && Number.isFinite(raw.expires) ? raw.expires : 0;
  const expires = rawExp > 0 ? rawExp : jwtExp;
  const accountId =
    (typeof raw.accountId === "string" && raw.accountId.trim()) ||
    (typeof raw.account_id === "string" && raw.account_id.trim()) ||
    payload?.["https://api.openai.com/auth"]?.chatgpt_account_id ||
    "";
  const refresh = allowRefresh
    ? (typeof raw.refresh === "string" ? raw.refresh.trim() : typeof raw.refresh_token === "string" ? raw.refresh_token.trim() : "")
    : "";

  return { type: "oauth", access, refresh, expires, accountId };
}

function isFresh(cred, nowMs) {
  return Boolean(cred?.access && cred.expires > nowMs + OAUTH_REFRESH_WINDOW_MS);
}

function readJsonFileSafe(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function readDefaultKeychain() {
  if (process.platform !== "darwin") return null;
  const result = spawnSync(
    "security",
    ["find-generic-password", "-s", KEYCHAIN_SERVICE, "-a", KEYCHAIN_ACCOUNT, "-w"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 3_000 },
  );
  if (result.status !== 0 || !result.stdout) return null;
  try {
    return JSON.parse(result.stdout.trim());
  } catch {
    return null;
  }
}

/**
 * Hydrate PI_CODEX_OAUTH_JSON for local Studio runs without mutating shared
 * Pi Agent or Codex CLI refresh-token families. Never runs in Vercel or
 * isolated mode, and never returns or logs raw secrets.
 */
export function hydrateLocalCodexOAuth({
  env = process.env,
  nowMs = Date.now(),
  homeDir = homedir(),
  readKeychain = readDefaultKeychain,
} = {}) {
  if (isIsolatedRuntime() || env.ATELIER_GATE_ISOLATED === "1" || env.VERCEL === "1") {
    return { hydrated: false, source: null, expiresAt: null };
  }
  if ((env.PI_CODEX_OAUTH_JSON || "").trim() || (env.PI_CODEX_ACCESS_TOKEN || "").trim()) {
    return { hydrated: false, source: "env", expiresAt: null };
  }

  const keychainRaw = readKeychain();
  const keychainCred = normalizeCandidate(keychainRaw?.["openai-codex"] || keychainRaw, {
    allowRefresh: true,
  });
  if (isFresh(keychainCred, nowMs)) {
    env.PI_CODEX_OAUTH_JSON = JSON.stringify({ "openai-codex": keychainCred });
    return {
      hydrated: true,
      source: "keychain",
      expiresAt: new Date(keychainCred.expires).toISOString(),
    };
  }

  const piRaw = readJsonFileSafe(join(homeDir, ".pi", "agent", "auth.json"));
  const piCred = normalizeCandidate(piRaw?.["openai-codex"], { allowRefresh: false });
  if (isFresh(piCred, nowMs)) {
    env.PI_CODEX_OAUTH_JSON = JSON.stringify({ "openai-codex": piCred });
    return {
      hydrated: true,
      source: "pi-agent-readonly",
      expiresAt: new Date(piCred.expires).toISOString(),
    };
  }

  const codexRaw = readJsonFileSafe(join(homeDir, ".codex", "auth.json"));
  const codexCred = normalizeCandidate(codexRaw?.tokens || codexRaw, { allowRefresh: false });
  if (isFresh(codexCred, nowMs)) {
    env.PI_CODEX_OAUTH_JSON = JSON.stringify({ "openai-codex": codexCred });
    return {
      hydrated: true,
      source: "codex-cli-readonly",
      expiresAt: new Date(codexCred.expires).toISOString(),
    };
  }

  if (keychainCred?.refresh) {
    env.PI_CODEX_OAUTH_JSON = JSON.stringify({ "openai-codex": keychainCred });
    return {
      hydrated: true,
      source: "keychain-refresh",
      expiresAt: keychainCred.expires ? new Date(keychainCred.expires).toISOString() : null,
    };
  }

  return { hydrated: false, source: null, expiresAt: null };
}
