import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { parse as parseYaml } from "yaml";

const root = new URL("..", import.meta.url).pathname;
const at = (...parts) => join(root, ...parts);
const fileUrl = (path) => pathToFileURL(path).href;
const args = process.argv.slice(2);
const flag = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const only = flag("--only")?.split(",");

const W = 1440;
const H = 900;
const SCALE = 1200 / W;
const CROP = 630 / SCALE;

const frontmatter = (file) => parseYaml(readFileSync(file, "utf8").match(/^---\n([\s\S]*?)\n---/)[1]);
const entries = (dir) =>
  readdirSync(at(dir))
    .filter((file) => /\.mdx?$/.test(file))
    .map((file) => ({ id: file.replace(/\.mdx?$/, ""), ...frontmatter(at(dir, file)) }))
    .sort((a, b) => new Date(b.date) - new Date(a.date));
const font = (prefix) => {
  const file = readdirSync(at("public/fonts")).find((name) => name.startsWith(`${prefix}.`));
  if (!file) throw new Error(`no font ${prefix} in public/fonts`);
  return fileUrl(at("public/fonts", file));
};

const projects = entries("content/projects");
const writings = entries("content/writings");
const cover = (id) => (existsSync(at("src/assets/writing", `${id}.webp`)) ? at("src/assets/writing", `${id}.webp`) : undefined);
const projectImage = (project) => (project.image ? at("content/projects", project.image) : undefined);

const picture = (src, extra = {}) => (src ? { src, ...extra } : undefined);
const cards = [
  { slug: "projects", title: "projects", text: "things i've built, crashed, raced and occasionally won with.", image: picture(projectImage(projects[0]), { position: projects[0].imagePosition }) },
  { slug: "writing", title: "writing", text: "essays, lists and the occasional rant.", image: picture(writings.map((w) => cover(w.id)).find(Boolean), { ratio: 16 / 9 }) },
  { slug: "404", title: "404", text: "looks like this page wandered off." },
  { slug: "default", title: "rohanth marem", text: "cs @ waterloo — i like to sidequest." },
  ...projects.map((p) => ({ slug: `projects-${p.id}`, title: p.title, text: p.description, image: picture(projectImage(p), { position: p.imagePosition }) })),
  ...writings.map((w) => ({ slug: `writing-${w.id}`, title: w.title, text: w.description, image: picture(cover(w.id), { ratio: 16 / 9 }) })),
].filter((card) => !only || only.includes(card.slug));

const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const horizon = readFileSync(at("src/scripts/horizon.js"), "utf8");
const titleSize = (title) => (title.length <= 14 ? 66 : title.length <= 24 ? 54 : 44);
const PHOTO_W = 600;

function render(card) {
  const photoH = card.image ? Math.round(PHOTO_W / (card.image.ratio ?? 4 / 3)) : 0;
  const photoTop = Math.round((CROP - photoH) / 2) + 14;
  return `<!doctype html><html data-mode="light"><head><meta charset="utf-8"><style>
  @font-face { font-family: "Geist Pixel"; src: url("${font("geist-pixel-square")}"); }
  @font-face { font-family: "Redaction"; src: url("${font("redaction-regular")}"); font-weight: 300 500; size-adjust: 112%; }
  html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; background: #fff; -webkit-font-smoothing: antialiased; }
  .field { position: absolute; inset: 0; }
  canvas { position: absolute; width: 100%; height: 100%; image-rendering: pixelated; }
  .copy { position: absolute; left: 96px; bottom: ${H - Math.round(CROP) + 88}px; width: ${card.image ? 620 : 1000}px; color: #11141c; }
  h1 { margin: 0; font: 400 ${titleSize(card.title)}px/1.08 "Geist Pixel", monospace; }
  p { margin: 26px 0 0; font: 400 34px/1.4 Redaction, Georgia, serif; color: rgb(17 20 28 / 0.72); }
  .photo { position: absolute; left: 800px; top: ${photoTop}px; width: ${PHOTO_W}px; height: ${photoH}px; rotate: 6deg;
    filter: drop-shadow(0 2px 3px rgb(30 25 25 / 0.3)) drop-shadow(0 22px 34px rgb(30 25 25 / 0.26)); }
  .photo img { display: block; width: 100%; height: 100%; object-fit: cover; }
</style></head><body>
  <div class="field"><canvas data-horizon=""></canvas></div>
  <div class="copy"><h1>${esc(card.title)}</h1>${card.text ? `<p>${esc(card.text)}</p>` : ""}</div>
  ${card.image ? `<div class="photo"><img src="${fileUrl(card.image.src)}" style="object-position:${card.image.position === "top" ? "50% 0%" : card.image.position ?? "50% 50%"}"></div>` : ""}
  <script>${horizon}</script>
</body></html>`;
}

const clock = `(() => {
  let now = 0, queue = [];
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => { queue.push(cb); return queue.length; };
  window.__advance = (ms) => { now += ms; const run = queue; queue = []; run.forEach((cb) => cb(now)); };
  sessionStorage.setItem("horizon-in", "1");
})();`;

const require = createRequire(import.meta.url);
function loadPlaywright() {
  const candidates = [process.env.PLAYWRIGHT_CORE, "playwright-core", "playwright"].filter(Boolean);
  const npx = join(homedir(), ".npm/_npx");
  if (existsSync(npx)) for (const dir of readdirSync(npx)) candidates.push(join(npx, dir, "node_modules/playwright-core"));
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch {}
  }
  throw new Error("playwright-core not found; set PLAYWRIGHT_CORE=/path/to/playwright-core");
}
const { chromium } = loadPlaywright();
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });

const work = mkdtempSync(join(tmpdir(), "og-"));
mkdirSync(at("public/og"), { recursive: true });
try {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
  await context.addInitScript(clock);
  const page = await context.newPage();
  for (const card of cards) {
    const html = join(work, `${card.slug}.html`);
    writeFileSync(html, render(card));
    await page.goto(fileUrl(html), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    for (let frame = 0; frame < 150; frame++) await page.evaluate((ms) => window.__advance(ms), 1000 / 30);
    const png = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: W, height: CROP } });
    const out = at("public/og", `${card.slug}.jpg`);
    await sharp(png).jpeg({ quality: 84, mozjpeg: true, chromaSubsampling: "4:4:4" }).toFile(out);
    console.log(`og/${card.slug}.jpg  ${Math.round(statSync(out).size / 1024)}KB`);
  }
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}
