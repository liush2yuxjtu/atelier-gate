import { fork, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const studio = fileURLToPath(new URL("../server/local-studio.mjs", import.meta.url));
const viteBin = fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url));
const api = fork(studio, args.includes("--isolated") ? ["--isolated"] : [], {
  stdio: "inherit",
  env: { ...process.env, ATELIER_GATE_API_PORT: process.env.ATELIER_GATE_API_PORT ?? "0" },
});
let web;
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of [web, api]) {
    if (child && child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
  }
}

function supervise(child) {
  child.on("error", (error) => {
    console.error(error.message);
    stop(1);
  });
  child.on("exit", (code) => stop(code ?? 1));
}

supervise(api);
api.once("message", ({ port }) => {
  if (stopping) return;
  web = spawn(process.execPath, [viteBin, ...args.filter((arg) => arg !== "--isolated")], {
    stdio: "inherit",
    env: { ...process.env, ATELIER_GATE_API_PORT: String(port) },
  });
  supervise(web);
});
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
