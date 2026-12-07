import { ensureTelemetrySchema } from "../server/telemetry.mjs";

try {
  if (await ensureTelemetrySchema()) {
    console.log("Telemetry schema is ready.");
  } else {
    console.error("Telemetry migration requires POSTGRES_URL_NON_POOLING or POSTGRES_URL.");
    process.exitCode = 1;
  }
} catch {
  console.error("Telemetry migration failed. Check database connectivity and migration privileges.");
  process.exitCode = 1;
}
