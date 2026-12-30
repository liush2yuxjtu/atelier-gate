// Publish the exact CLI runtime and index as a self-contained browser asset.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const asset = fileURLToPath(new URL("../public/data/check-garment.html", import.meta.url));
const scratch = mkdtempSync(join(dirname(asset), ".pattern-"));
try {
  const file = join(scratch, "check-garment.html");
  execFileSync("check-garment", ["--bake", file, "--view", "atlas"], { stdio: "inherit" });
  const text = readFileSync(file, "utf8");
  for (const marker of ["check-garment.reference.v1", "fs:simon/simon.collarStand", '"axis":"V5"', 'data-view="atlas"']) {
    if (!text.includes(marker)) throw new Error("Incomplete pattern atlas. Install check-garment 0.7+.");
  }
  renameSync(file, asset);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
