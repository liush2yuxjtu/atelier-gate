// Sync lightweight check-garment 0.8.0 JSON catalogs (68 garments, 19 sleeves, 34 collars, 184 crafts, 305 taxonomy tags)
// into src/lib/data/garment-catalog/ so both browser Vite chunks and Node tests consume one single source of truth.
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = resolve(repoRoot, "../check-garment/src/check_garment/assets");
const targetDir = resolve(repoRoot, "src/lib/data/garment-catalog");

const ASSETS = ["wardrobe.json", "atlas.json", "taxonomy.json"];

mkdirSync(targetDir, { recursive: true });

for (const file of ASSETS) {
  const src = resolve(sourceDir, file);
  const dst = resolve(targetDir, file);
  if (!existsSync(src)) {
    throw new Error(`Missing check-garment asset: ${src}`);
  }
  JSON.parse(readFileSync(src, "utf8"));
  copyFileSync(src, dst);
  const sizeKb = (statSync(dst).size / 1024).toFixed(1);
  console.log(`[sync-garment-catalog] ${file} -> ${sizeKb} KB`);
}
