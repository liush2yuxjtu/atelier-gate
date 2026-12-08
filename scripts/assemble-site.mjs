import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const distDir = resolve(root, "dist");
const siteDir = resolve(root, "site");
const samplesDir = resolve(root, "public/samples");

await mkdir(distDir, { recursive: true });
for (const entry of await readdir(distDir)) {
  if (entry === "app") continue;
  await rm(resolve(distDir, entry), { recursive: true, force: true });
}
await cp(samplesDir, resolve(distDir, "samples"), { recursive: true, force: true });
await cp(siteDir, distDir, { recursive: true, force: true });

console.log("Assembled unified Atelier Gate site in dist/");
