/**
 * Explicit State Machine: OAuthCredentialMachine
 * Maps 1-to-1 to tla/OAuthCredentialMachine.tla.
 *
 * States:
 *   - "unconfigured"     : no credential loaded / missing access token
 *   - "valid"            : credential present and not within expiry window
 *   - "expiring_soon"    : credential within refresh window (expires - now <= 60s)
 *   - "refreshing"       : single-flight OAuth refresh_token exchange in progress
 *   - "fallback_existing": refresh failed; safely reusing existing access token
 */

export const OAUTH_REFRESH_WINDOW_MS = 60_000;

export const OAUTH_TRANSITIONS = Object.freeze({
  unconfigured: Object.freeze({
    LOAD_MISSING: "unconfigured",
    LOAD_VALID: "valid",
    LOAD_EXPIRING: "expiring_soon",
  }),
  valid: Object.freeze({
    TICK_EXPIRING: "expiring_soon",
    LOAD_MISSING: "unconfigured",
    LOAD_VALID: "valid",
    LOAD_EXPIRING: "expiring_soon",
  }),
  expiring_soon: Object.freeze({
    START_REFRESH: "refreshing",
    FALLBACK_NO_REFRESH_TOKEN: "fallback_existing",
    LOAD_VALID: "valid",
    LOAD_MISSING: "unconfigured",
  }),
  refreshing: Object.freeze({
    REFRESH_SUCCEED: "valid",
    REFRESH_FAIL: "fallback_existing",
  }),
  fallback_existing: Object.freeze({
    LOAD_MISSING: "unconfigured",
    LOAD_VALID: "valid",
    LOAD_EXPIRING: "expiring_soon",
  }),
});

export function createInitialOAuthState() {
  return {
    phase: "unconfigured",
    credential: null,
    refreshInFlight: false,
    lastRefreshError: null,
  };
}

export function classifyCredentialFreshness(cred, nowMs = Date.now()) {
  if (!cred || typeof cred.access !== "string" || cred.access.length === 0) {
    return "unconfigured";
  }
  if (
    typeof cred.expires === "number" &&
    nowMs >= cred.expires - OAUTH_REFRESH_WINDOW_MS
  ) {
    return "expiring_soon";
  }
  return "valid";
}

export function oauthTransition(state, event) {
  switch (event.type) {
    case "LOAD_MISSING":
      if (state.phase === "refreshing") return state;
      return {
        phase: "unconfigured",
        credential: null,
        refreshInFlight: false,
        lastRefreshError: null,
      };
    case "LOAD_VALID":
      if (state.phase === "refreshing") return state;
      return {
        phase: "valid",
        credential: event.credential,
        refreshInFlight: false,
        lastRefreshError: null,
      };
    case "LOAD_EXPIRING":
      if (state.phase === "refreshing") return state;
      return {
        phase: "expiring_soon",
        credential: event.credential,
        refreshInFlight: false,
        lastRefreshError: null,
      };
    case "START_REFRESH":
      if (state.phase !== "expiring_soon" || state.refreshInFlight) return state;
      if (
        !state.credential ||
        typeof state.credential.refresh !== "string" ||
        state.credential.refresh.length === 0
      ) {
        return {
          ...state,
          phase: "fallback_existing",
          refreshInFlight: false,
          lastRefreshError: "missing_refresh_token",
        };
      }
      return {
        ...state,
        phase: "refreshing",
        refreshInFlight: true,
        lastRefreshError: null,
      };
    case "REFRESH_SUCCEED":
      if (state.phase !== "refreshing") return state;
      return {
        phase: "valid",
        credential: event.credential,
        refreshInFlight: false,
        lastRefreshError: null,
      };
    case "REFRESH_FAIL":
      if (state.phase !== "refreshing") return state;
      return {
        ...state,
        phase: "fallback_existing",
        refreshInFlight: false,
        lastRefreshError: event.error || "refresh_failed",
      };
    case "FALLBACK_NO_REFRESH_TOKEN":
      if (state.phase !== "expiring_soon") return state;
      return {
        ...state,
        phase: "fallback_existing",
        refreshInFlight: false,
        lastRefreshError: "missing_refresh_token",
      };
    default:
      return state;
  }
}

export function assertOAuthInvariants(state) {
  if (state.phase === "refreshing") {
    if (!state.refreshInFlight || !state.credential) {
      throw new Error(
        "OAuthCredentialMachine invariant violated: refreshing requires refreshInFlight && credential",
      );
    }
  } else if (state.refreshInFlight) {
    throw new Error(
      "OAuthCredentialMachine invariant violated: refreshInFlight must be false outside refreshing",
    );
  }
  if (state.phase === "unconfigured" && state.credential !== null) {
    throw new Error(
      "OAuthCredentialMachine invariant violated: unconfigured must have null credential",
    );
  }
  if (state.phase !== "unconfigured" && state.credential === null) {
    throw new Error(
      "OAuthCredentialMachine invariant violated: configured phase requires non-null credential",
    );
  }
}
