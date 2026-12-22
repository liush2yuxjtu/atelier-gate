import { cp, lstat, mkdir, readdir, rm } from "node:fs/promises";
import { basename, resolve } from "node:path";

const root = process.cwd();
const distDir = resolve(root, "dist");
const siteDir = resolve(root, "site");
const samplesDir = resolve(root, "public/samples");

const PUBLIC_SITE_ENTRIES = [
  "index.html", "blog", "changelog", "compare", "i18n", "posters", "videos",
  "apple-touch-icon.png", "changelog.js", "favicon.ico", "favicon.png",
  "llms.txt", "preset-ids.js", "robots.txt", "sitemap.xml", "styles.css", "telemetry.js",
];

async function isPublicSource(path) {
  if (basename(path).startsWith(".")) return false;
  const entry = await lstat(path);
  return entry.isDirectory() || entry.isFile();
}

async function assertPublicTree(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.name.startsWith(".") || !(entry.isFile() || entry.isDirectory())) {
      throw new Error("Non-public entry in site output: " + path);
    }
    if (entry.isDirectory()) await assertPublicTree(path);
  }
}

await mkdir(distDir, { recursive: true });
for (const entry of await readdir(distDir)) {
  if (entry === "app") continue;
  await rm(resolve(distDir, entry), { recursive: true, force: true });
}
const copyOptions = { recursive: true, filter: isPublicSource };
await assertPublicTree(distDir);
await cp(samplesDir, resolve(distDir, "samples"), copyOptions);
for (const entry of PUBLIC_SITE_ENTRIES) {
  const source = resolve(siteDir, entry);
  if (!(await isPublicSource(source))) throw new Error("Invalid public asset: " + source);
  await cp(source, resolve(distDir, entry), copyOptions);
}
await assertPublicTree(distDir);

console.log("Assembled unified Atelier Gate site in dist/");
