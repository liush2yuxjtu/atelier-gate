#!/usr/bin/env node
/**
 * Stdio MCP server for Atelier Gate (`node mcp/server.mjs`).
 * Reuses the exact same JSON-RPC 2.0 dispatcher as `api/mcp.mjs`.
 */

import readline from "node:readline";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dispatchMcpRpc } from "../api/mcp.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
process.chdir(resolve(__dirname, ".."));
if (process.argv.includes("--isolated")) process.env.ATELIER_GATE_ISOLATED = "1";

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let frame;
  try {
    frame = JSON.parse(trimmed);
  } catch {
    process.stdout.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      })}\n`,
    );
    return;
  }
  let response;
  try {
    response = await dispatchMcpRpc(frame);
  } catch {
    response = {
      jsonrpc: "2.0",
      id: frame?.id ?? null,
      error: { code: -32603, message: "Internal error" },
    };
  }
  if (response !== null) {
    process.stdout.write(`${JSON.stringify(response)}\n`);
  }
});
