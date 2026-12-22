#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const TLA_DIR = join(ROOT, "tla");

function findJavaBin() {
  const candidates = [
    process.env.TLA_JAVA_BIN,
    join(homedir(), ".cache/atelier-eve/tla/java21/Contents/Home/bin/java"),
    "/opt/homebrew/opt/openjdk@21/bin/java",
    "/opt/homebrew/opt/openjdk/bin/java",
    "java",
  ].filter(Boolean);

  for (const bin of candidates) {
    if (bin !== "java" && !existsSync(bin)) continue;
    const probe = spawnSync(bin, ["-version"], { encoding: "utf8" });
    if (probe.status === 0) return bin;
  }
  throw new Error(
    "Java runtime not found. Set TLA_JAVA_BIN or install Java 21.",
  );
}

function findTlaJar() {
  const candidates = [
    process.env.TLA2TOOLS_JAR,
    join(homedir(), ".cache/atelier-eve/tla/tla2tools.jar"),
    "/usr/local/lib/tla2tools.jar",
    "/opt/homebrew/share/tla2tools.jar",
  ].filter(Boolean);

  for (const jar of candidates) {
    if (existsSync(jar)) return jar;
  }
  throw new Error(
    "tla2tools.jar not found. Set TLA2TOOLS_JAR or place it in ~/.cache/atelier-eve/tla/tla2tools.jar.",
  );
}

function runTlcSpec(javaBin, tlaJar, specName) {
  const tlaPath = join(TLA_DIR, `${specName}.tla`);
  const cfgPath = join(TLA_DIR, `${specName}.cfg`);
  if (!existsSync(tlaPath) || !existsSync(cfgPath)) {
    throw new Error(`Missing .tla or .cfg for ${specName}`);
  }

  const metaDir = mkdtempSync(join(tmpdir(), `tlc-${specName}-`));
  try {
    const started = Date.now();
    const res = spawnSync(
      javaBin,
      [
        "-XX:+UseParallelGC",
        "-XX:ActiveProcessorCount=2",
        "-cp",
        tlaJar,
        "tlc2.TLC",
        "-workers",
        "2",
        "-cleanup",
        "-metadir",
        metaDir,
        "-config",
        cfgPath,
        tlaPath,
      ],
      {
        cwd: TLA_DIR,
        encoding: "utf8",
        maxBuffer: 10 * 1024 * 1024,
      },
    );
    const elapsedMs = Date.now() - started;
    const combined = `${res.stdout || ""}\n${res.stderr || ""}`;

    const statesMatch = combined.match(
      /(\d+)\s+states generated,\s+(\d+)\s+distinct states found/,
    );
    const depthMatch = combined.match(/The depth of the complete state graph search is (\d+)/);
    const ok =
      res.status === 0 &&
      combined.includes("Model checking completed. No error has been found.");

    return {
      specName,
      ok,
      elapsedMs,
      statesGenerated: statesMatch ? Number(statesMatch[1]) : 0,
      distinctStates: statesMatch ? Number(statesMatch[2]) : 0,
      depth: depthMatch ? Number(depthMatch[1]) : null,
      output: combined,
    };
  } finally {
    rmSync(metaDir, { recursive: true, force: true });
  }
}

function main() {
  const javaBin = findJavaBin();
  const tlaJar = findTlaJar();

  const specs = readdirSync(TLA_DIR)
    .filter((f) => f.endsWith(".tla"))
    .map((f) => basename(f, ".tla"))
    .sort();

  if (specs.length === 0) {
    console.error("No .tla specifications found in tla/");
    process.exit(1);
  }

  console.log(`TLA+ Verification Suite (${specs.length} specs)`);
  console.log(`Java: ${javaBin}`);
  console.log(`TLC : ${tlaJar}\n`);

  let failed = 0;
  let totalDistinct = 0;
  for (const specName of specs) {
    const result = runTlcSpec(javaBin, tlaJar, specName);
    totalDistinct += result.distinctStates;
    if (result.ok) {
      console.log(
        `[PASS] ${result.specName.padEnd(28)} distinct=${String(result.distinctStates).padStart(7)}  generated=${String(result.statesGenerated).padStart(8)}  depth=${String(result.depth ?? "-").padStart(3)}  (${result.elapsedMs} ms)`,
      );
    } else {
      failed += 1;
      console.error(`[FAIL] ${result.specName} (${result.elapsedMs} ms)`);
      console.error(result.output);
    }
  }

  console.log(
    `\nSummary: ${specs.length - failed}/${specs.length} passed, ${totalDistinct} total distinct states checked.`,
  );
  if (failed > 0) {
    process.exit(1);
  }
}

main();
