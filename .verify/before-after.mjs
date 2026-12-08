import { readFile, writeFile } from "node:fs/promises";
import { dirname, extname, relative, resolve, sep } from "node:path";

const [manifestFile, outputFile] = process.argv.slice(2);
if (!manifestFile || !outputFile || process.argv.length !== 4) {
  throw new Error("Usage: node .verify/before-after.mjs <manifest.json> <output.html>");
}
const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
const manifestDir = dirname(resolve(manifestFile));
const outputDir = dirname(resolve(outputFile));
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const textTypes = new Set([".txt", ".log", ".json", ".jsonl", ".md"]);

function field(record, name) {
  const value = record[name];
  if (typeof value !== "string" || !value.trim()) throw new Error(`Missing ${name}`);
  return value;
}

function escape(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function link(file) {
  return relative(outputDir, resolve(manifestDir, file)).split(sep).map(encodeURIComponent).join("/");
}

async function capture(file, phase) {
  const path = resolve(manifestDir, file);
  const extension = extname(path).toLowerCase();
  const bytes = await readFile(path);
  if (extension === ".png") {
    if (bytes.length < 24 || !bytes.subarray(0, 8).equals(pngHeader) || bytes.toString("ascii", 12, 16) !== "IHDR") {
      throw new Error(`Invalid PNG: ${file}`);
    }
    const size = `${bytes.readUInt32BE(16)} × ${bytes.readUInt32BE(20)}`;
    const image = `<img src="data:image/png;base64,${bytes.toString("base64")}" alt="${phase} · ${size}">`;
    return {
      type: "PNG",
      size,
      html: `<button class="capture-zoom" type="button" aria-label="放大 ${phase}" aria-haspopup="dialog">${image}</button>`,
    };
  }
  if (!textTypes.has(extension) || !bytes.length) throw new Error(`Expected a PNG or UTF-8 runtime record: ${file}`);
  const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  return { type: "text", html: `<pre>${escape(content)}</pre>` };
}

if (!Array.isArray(manifest.pairs) || !manifest.pairs.length) throw new Error("Provide at least one comparable pair.");
const sections = await Promise.all(manifest.pairs.map(async pair => {
  const label = field(pair, "label");
  const { surface = "visual" } = pair;
  if (surface !== "visual" && surface !== "text") {
    throw new Error(`Invalid surface for "${label}". Use "visual" or "text".`);
  }

  const files = [field(pair, "before"), field(pair, "after")];
  const phases = ["BEFORE", "AFTER"];
  const captures = await Promise.all(files.map((file, index) => capture(file, phases[index])));
  const expectedType = surface === "visual" ? "PNG" : "text";
  if (captures.some(capture => capture.type !== expectedType)) {
    throw new Error(surface === "visual"
      ? `Visual pair "${label}" requires BEFORE and AFTER PNG captures. Link raw diagnostics in D1.`
      : `Text pair "${label}" requires BEFORE and AFTER UTF-8 output from the user-facing interface.`);
  }
  if (captures[0].size !== captures[1].size) {
    throw new Error(`Mismatched viewport for "${label}".`);
  }
  const figures = captures.map(({ html, type }, index) => {
    const sourceLabel = type === "PNG" ? "原图" : "原文";
    return `<figure><figcaption><strong>${phases[index]}</strong><a href="${link(files[index])}">${sourceLabel}</a></figcaption>${html}</figure>`;
  });
  const review = field(pair, "review").trim();
  const input = field(pair, "input").trim();
  const checkpoint = field(pair, "checkpoint").trim();
  return `<section>
  <div class="pair-head">
    <h2>${escape(label)}</h2>
    <p class="cue">${escape(review)}</p>
    <details class="meta"><summary>详情</summary><dl><dt>输入</dt><dd>${escape(input)}</dd><dt>检查点</dt><dd>${escape(checkpoint)}</dd></dl></details>
  </div>
  <div class="pair">${figures.join("\n")}</div>
</section>`;
}));

const title = escape(field(manifest, "title"));
const transcript = field(manifest, "transcript");
const check = field(manifest, "check");
await Promise.all([readFile(resolve(manifestDir, transcript)), readFile(resolve(manifestDir, check))]);
await writeFile(outputFile, `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 10px 12px 24px; font: 13px/1.45 system-ui, sans-serif; color: #1c2021; background: #f2f2ee; }
  header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 8px 12px; margin-bottom: 10px; border: 1px solid #dedfd9; border-radius: 8px; background: #fff; }
  h1 { margin: 0; font-size: 15px; font-weight: 600; }
  .header-links { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin-inline-start: auto; font-size: 12px; }
  .mode-bar { display: inline-flex; gap: 4px; }
  .mode-bar button { border: 1px solid #d4d6ce; background: #f8f8f5; color: #202526; border-radius: 6px; padding: 3px 9px; font: inherit; font-size: 12px; cursor: pointer; }
  .mode-bar button[aria-pressed="true"] { background: #1f4d45; border-color: #1f4d45; color: #fff; }
  section { margin-bottom: 12px; border: 1px solid #dedfd9; border-radius: 8px; background: #fff; overflow: hidden; }
  .pair-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px; padding: 8px 12px; border-bottom: 1px solid #ecece7; }
  h2 { margin: 0; font-size: 14px; font-weight: 600; }
  .cue { margin: 0; color: #565d5f; font-size: 12px; }
  details.meta { margin-inline-start: auto; font-size: 12px; color: #565d5f; }
  details.meta summary { cursor: pointer; list-style: none; user-select: none; }
  details.meta summary::-webkit-details-marker { display: none; }
  details.meta summary::before { content: "▸ "; }
  details.meta[open] summary::before { content: "▾ "; }
  details.meta dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 12px; margin: 8px 0 0; padding: 8px 10px; background: #f8f8f5; border-radius: 6px; }
  dt { font-weight: 600; color: #202526; }
  dd { margin: 0; overflow-wrap: anywhere; }
  a { color: #21534a; text-decoration: none; }
  a:hover { text-decoration: underline; }
  .pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; padding: 6px; background: #e8e9e3; }
  body[data-layout="stack"] .pair { grid-template-columns: 1fr; }
  figure { margin: 0; border-radius: 4px; background: #fff; overflow: hidden; }
  figcaption { display: flex; align-items: center; gap: 8px; padding: 5px 10px; font-size: 12px; border-bottom: 1px solid #ecece7; background: #fafaf7; }
  figcaption a { margin-inline-start: auto; }
  .capture-zoom { display: block; width: 100%; padding: 0; border: 0; background: none; cursor: zoom-in; }
  .capture-zoom:focus-visible { outline: 2px solid #21534a; outline-offset: -2px; }
  img { display: block; width: 100%; height: auto; }
  pre { margin: 0; padding: 12px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; }
  dialog.lightbox { max-width: 98vw; padding: 0; border: 0; border-radius: 8px; background: #111; overflow: hidden; }
  dialog.lightbox[open] { display: grid; grid-template-rows: minmax(0, 1fr); }
  dialog.lightbox::backdrop { background: rgba(0, 0, 0, 0.82); }
  .zoomed-capture { overflow: auto; }
  .zoomed-capture img { width: auto; max-width: 100%; }
  .lightbox form { position: absolute; inset-block-start: 8px; inset-inline-end: 8px; }
  .lightbox button { width: 36px; height: 36px; border: 0; border-radius: 6px; color: #fff; background: #202526; font-size: 24px; cursor: pointer; }
  @media (max-width: 760px) {
    body { padding: 6px; }
    .pair { grid-template-columns: 1fr; }
    .mode-bar { display: none; }
  }
</style>
<body data-layout="side">
<header>
  <h1>${title}</h1>
  <div class="mode-bar" role="group" aria-label="视图布局">
    <button type="button" data-mode="side" aria-pressed="true">并排</button>
    <button type="button" data-mode="stack" aria-pressed="false">全宽大图</button>
  </div>
  <div class="header-links">
    <a href="${link(transcript)}">运行记录</a>
    <a href="${link(check)}">检查脚本</a>
    <details class="meta">
      <summary>版本与环境</summary>
      <dl>
        <dt>BEFORE</dt><dd>${escape(field(manifest, "beforeVersion"))}</dd>
        <dt>AFTER</dt><dd>${escape(field(manifest, "afterVersion"))}</dd>
        <dt>环境</dt><dd>${escape(field(manifest, "environment"))}</dd>
        <dt>人工复核</dt><dd>等待审阅</dd>
      </dl>
    </details>
  </div>
</header>
${sections.join("\n")}
<dialog class="lightbox" aria-label="截图预览">
  <form method="dialog"><button type="submit" aria-label="关闭截图预览" autofocus>×</button></form>
  <div class="zoomed-capture"><img alt=""></div>
</dialog>
<script>
  const layouts = document.querySelectorAll(".mode-bar button");
  for (const layout of layouts) {
    layout.addEventListener("click", () => {
      document.body.dataset.layout = layout.dataset.mode;
      for (const option of layouts) option.setAttribute("aria-pressed", String(option === layout));
    });
  }
  const dialog = document.querySelector(".lightbox");
  const zoomedImage = dialog.querySelector("img");
  for (const trigger of document.querySelectorAll(".capture-zoom")) {
    trigger.addEventListener("click", () => {
      const image = trigger.querySelector("img");
      zoomedImage.src = image.src;
      zoomedImage.alt = image.alt;
      dialog.showModal();
    });
  }
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
</script>
</body>
</html>
`, { flag: "wx" });
console.log(outputFile);
