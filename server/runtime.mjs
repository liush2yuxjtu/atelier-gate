export function isIsolatedRuntime() {
  return process.env.ATELIER_GATE_ISOLATED === "1";
}

export function postgresUrl() {
  if (isIsolatedRuntime()) return "";
  return (process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL || "").trim();
}
