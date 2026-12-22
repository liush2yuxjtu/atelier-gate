export function resolveLocalApiPort(configuredPort = process.env.ATELIER_GATE_API_PORT ?? "8901") {
  const port = Number(configuredPort);
  if (!/^\d+$/.test(String(configuredPort)) || !Number.isInteger(port) || port > 65535) {
    throw new Error("Atelier Gate API port must be an integer between 0 and 65535");
  }
  return port;
}
