import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const dist = new URL("../dist/", import.meta.url).pathname;
const htmlFiles = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return name === "iterations" ? [] : htmlFiles(path);
  return name.endsWith(".html") ? [path] : [];
});

test("no page ships a dark mode", () => {
  for (const file of htmlFiles(dist)) {
    const html = readFileSync(file, "utf8");
    assert.doesNotMatch(html, /data-mode-toggle|prefers-color-scheme: dark|data-mode="dark"/, file);
  }
});

const mainOf = (html) => html.match(/<main[\s\S]*?<\/main>/)?.[0] ?? "";
const archiveOf = (page) => mainOf(readFileSync(join(dist, page, "index.html"), "utf8"));
const archiveRows = (page) => archiveOf(page).match(/<li\b[^>]*class="archive-row[\s\S]*?<\/li>/g) ?? [];
const pages = () => htmlFiles(dist).map((file) => ({ file, html: readFileSync(file, "utf8") }));

test("project cards and project lead images are plain photos, not dithered", () => {
  const projects = readFileSync(join(dist, "projects/index.html"), "utf8");
  assert.doesNotMatch(projects, /data-dither/);
  for (const file of htmlFiles(join(dist, "projects"))) {
    const lead = readFileSync(file, "utf8").match(/<figure class="fig lead-figure[\s\S]*?<\/figure>/)?.[0];
    if (lead) assert.doesNotMatch(lead, /data-dither/, file);
  }
});

test("no scramble effects remain", () => {
  for (const { file, html } of pages()) assert.doesNotMatch(html, /data-scramble|scr-pending/, file);
});

test("sidebar and card title links all carry the hover colour class", () => {
  for (const { file, html } of pages()) {
    const nav = html.match(/<nav class="side-nav[\s\S]*?<\/nav>/)?.[0];
    for (const link of nav?.match(/<a[^>]*>[\s\S]*?<\/a>/g) ?? []) assert.match(link, /class="u [^"]*u-in-out/, `${file}: ${link.slice(0, 120)}`);
  }
  const projects = readFileSync(join(dist, "projects/index.html"), "utf8");
  assert.match(projects, /<h2[^>]*><a[^>]*><span class="u u-in-out[^"]*"/);
});

test("project rows sit under a year, with no overlay tag or url", () => {
  const main = archiveOf("projects");
  assert.doesNotMatch(main, /class="tag"|class="destination|write-up →|↗/);
  const groups = main.split(/<div class="year-group/).slice(1);
  assert.ok(groups.length > 0);
  for (const group of groups) {
    assert.match(group, /class="year-label[^>]*>\d{4}</);
    assert.match(group, /class="archive-row/);
  }
});

test("projects never show an exact date, while writing does", () => {
  const exactDate = /\b\d{2}\.\d{2}\.\d{2}\b|datetime="\d{4}-/;
  const frameOf = (html) => html.match(/<div class="frame[\s\S]*?<\/main>/)[0];
  for (const file of htmlFiles(join(dist, "projects"))) assert.doesNotMatch(frameOf(readFileSync(file, "utf8")), exactDate, file);
  assert.match(archiveOf("writing"), exactDate);
});

test("alphabot is gone from the projects page", () => {
  const html = readFileSync(join(dist, "projects/index.html"), "utf8");
  assert.doesNotMatch(html, /alphabot|discord bot/i);
});

test("no page has a site footer", () => {
  for (const { file, html } of pages()) assert.doesNotMatch(html, /<footer class="site-footer|last updated \d/, file);
});

test("neither the projects nor the writing list draws divider lines", () => {
  const source = readFileSync(new URL("../src/components/Archive.astro", import.meta.url), "utf8");
  assert.doesNotMatch(source, /border|<hr|divider/);
  for (const page of ["projects", "writing"]) assert.doesNotMatch(archiveOf(page), /<hr|divider/, page);
});

test("projects and writing share one layout, differing only by photos and dates", () => {
  const skeleton = (row) => [...row.replace(/<img[^>]*>|<time[\s\S]*?<\/time>/g, "").matchAll(/<(\w+)[^>]*>/g)]
    .map(([tag, name]) => `${name}.${(tag.match(/class="([^"]*)"/)?.[1] ?? "").replace(/ has-photo/, "")}`).join(" ");
  const shapes = new Set([...archiveRows("projects"), ...archiveRows("writing")].map(skeleton));
  assert.equal(shapes.size, 1, [...shapes].join("\n"));
});

test("notebook highlights take the colour of their section's tab", () => {
  const html = readFileSync(join(dist, "index.html"), "utf8");
  const tabs = Object.fromEntries([...html.matchAll(/<a class="tab"[^>]*data-nbo-goto="([^"]+)"[^>]*style="--tab:([^"]+)"/g)].map((m) => [m[1], m[2]]));
  const expected = { 3: tabs.people, 4: tabs.readings, 5: tabs.readings, 6: tabs.watching };
  const pagesWithMarks = [...html.matchAll(/<section[^>]*data-page="(\d+)"[^>]*>[\s\S]*?<\/section>/g)].filter((m) => m[0].includes("<mark"));
  assert.ok(pagesWithMarks.length > 0);
  for (const [page, n] of pagesWithMarks) {
    assert.ok(expected[n], `page ${n} has highlights but no section colour is expected`);
    assert.match(page.match(/^<section[^>]*>/)[0], new RegExp(`--tab:${expected[n]}`), `page ${n}`);
  }
});

test("the projects index lists each title and description before its thumbnail", () => {
  const rows = archiveRows("projects");
  assert.equal(rows.length, readdirSync(join(dist, "projects"), { withFileTypes: true }).filter(entry => entry.isDirectory()).length);
  for (const row of rows) {
    assert.match(row, /<h2[^>]*>\s*<a [^>]*href="[^"]+"[\s\S]*?<p[^>]*>[^<]+<\/p>[\s\S]*?<img [^>]*\salt(?:="")?(?=[\s>])[^>]*>/);
  }
});

test("the projects tagline is set at 16px", () => {
  const source = readFileSync(new URL("../src/components/Archive.astro", import.meta.url), "utf8");
  assert.match(source, /\.intro :global\(p\) \{[^}]*font: 16px\//);
  assert.match(archiveOf("projects"), /class="intro"[^>]*>\s*<p>things i/);
});

test("the list heading adds no padding above the list on projects and writing", () => {
  const source = readFileSync(new URL("../src/components/Archive.astro", import.meta.url), "utf8");
  assert.match(source, /\.head \{ padding-bottom: 0; \}/);
  for (const page of ["projects", "writing"]) assert.match(archiveOf(page), /class="page-head head"/, page);
});

test("the notebook appears only on the home, projects and writing landing pages", () => {
  const landings = ["index.html", "projects/index.html", "writing/index.html"].map((page) => join(dist, page));
  for (const { file, html } of pages()) {
    const hasNotebook = /<a\b[^>]*\s(?:data-nbo-open=|data-spine)|<[a-z]+\b[^>]*class="nbo\b/.test(html);
    assert.equal(hasNotebook, landings.includes(file), file);
  }
});

test("every project title is lowercase", () => {
  const titles = (html, pattern) => [...html.matchAll(pattern)].map(([, inner]) => inner.replace(/<[^>]*>/g, "").trim());
  const listed = titles(archiveOf("projects"), /<h2[^>]*>([\s\S]*?)<\/h2>/g);
  assert.ok(listed.length > 0);
  const pageTitles = htmlFiles(join(dist, "projects")).flatMap((file) => titles(mainOf(readFileSync(file, "utf8")), /<h1[^>]*>([\s\S]*?)<\/h1>/g).slice(0, 1));
  assert.ok(pageTitles.length > 0);
  for (const title of [...listed, ...pageTitles]) assert.equal(title, title.toLowerCase());
});

test("links change colour on hover instead of drawing an underline", () => {
  const css = readFileSync(new URL("../src/styles/global.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /\.u(?:-in-out)?::after|scaleX/);
  assert.match(css, /:is\(:hover, :focus-visible\) \.u-in-out[^{]*\{ color: var\(--accent\); \}/);
});

test("resting link underlines are a whole pixel thick so they all render alike", () => {
  const css = readFileSync(new URL("../src/styles/global.css", import.meta.url), "utf8");
  assert.match(css, /\.u-rest, \.prose a:not\(\[class\]\) \{ text-decoration: underline 1px /);
  assert.doesNotMatch(css, /\.u-rest::before/);
  assert.doesNotMatch(css, /0\.08em/);
});

test("the site serif is Redaction, served from a font file that exists", () => {
  const css = readFileSync(new URL("../src/styles/global.css", import.meta.url), "utf8");
  assert.match(css, /--serif: "Redaction", Georgia, serif;/);
  const faces = [...css.matchAll(/font-family: "Redaction"; src: url\("\/fonts\/([^"]+)"\)/g)].map((match) => match[1]);
  assert.equal(faces.length, 3);
  for (const face of faces) assert.ok(statSync(new URL(`../public/fonts/${face}`, import.meta.url)).size > 0, face);
  assert.match(readFileSync(join(dist, "writing/index.html"), "utf8"), /rel="preload" href="\/fonts\/redaction-regular\./);
});

test("titles are set in Redaction 35 while reading text stays in the clean cut", () => {
  const css = readFileSync(new URL("../src/styles/global.css", import.meta.url), "utf8");
  assert.match(css, /--serif-title: "Redaction 35", "Redaction", Georgia, serif;/);
  const faces = [...css.matchAll(/font-family: "Redaction 35"; src: url\("\/fonts\/([^"]+)"\)/g)].map((match) => match[1]);
  assert.equal(faces.length, 3);
  for (const face of faces) assert.ok(statSync(new URL(`../public/fonts/${face}`, import.meta.url)).size > 0, face);
  const source = (file) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
  assert.match(source("components/Archive.astro"), /\.archive-copy h2 \{[^}]*var\(--serif-title\)/);
  assert.match(source("components/Archive.astro"), /\.archive-copy p \{[^}]*var\(--serif\)/);
  assert.match(source("layouts/Post.astro"), /\.post \.mast h1 \{[^}]*var\(--serif-title\)/);
  assert.match(source("layouts/Post.astro"), /\.post \.prose \{[^}]*var\(--serif\)/);
});

test("mono type is only used for code blocks", () => {
  const sources = ["styles/global.css", "layouts/Post.astro", "layouts/Base.astro", "components/Archive.astro", "components/NotebookOpen.astro", "pages/404.astro", "pages/index.astro"];
  for (const file of sources) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /--mono/, file);
    for (const line of source.split("\n").filter((text) => text.includes("var(--code)"))) assert.match(line, /code \{|prose pre \{/, `${file}: ${line.trim().slice(0, 80)}`);
  }
});

test("the page background is plain, with no texture layer", () => {
  const css = readFileSync(new URL("../src/styles/global.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /body::after|feTurbulence/);
});

test("the homepage org links each have a logo and a pixelled name, with no @ handle", () => {
  const html = readFileSync(join(dist, "index.html"), "utf8");
  const orgs = html.match(/<a class="org"[\s\S]*?<\/a>/g) ?? [];
  assert.deepEqual(orgs.map((org) => org.match(/<span class="u[^>]*>([^<]+)<\/span>/)[1]), ["phoebe", "interact", "hackthenorth"]);
  for (const org of orgs) assert.match(org, /<svg class="logo"/);
  assert.doesNotMatch(html, /@hackthenorth<\/span>/);
  assert.match(readFileSync(new URL("../src/pages/index.astro", import.meta.url), "utf8"), /\.org \.u \{ font-family: var\(--serif-title\); \}/);
});

test("Redaction is scaled up to the old serif's size, with the homepage on the live sizes and line spacing", () => {
  const css = readFileSync(new URL("../src/styles/global.css", import.meta.url), "utf8");
  const faces = css.match(/@font-face \{ font-family: "Redaction(?: 35)?";[^}]*\}/g) ?? [];
  assert.equal(faces.length, 6);
  for (const face of faces) assert.match(face, /size-adjust: 112%;/);
  const source = readFileSync(new URL("../src/pages/index.astro", import.meta.url), "utf8");
  assert.match(source, /\.hero \.tagline \{[^}]*font: 400 19px\/1\.45 /);
  assert.match(source, /\.jots li \{[^}]*font: 300 16px\/1\.6 /);
  assert.match(source, /\.hero \.reach \{[^}]*font: 300 15px\/1\.7 /);
  assert.match(source, /\.jots \{[^}]*max-width: 70ch;/);
});

test("the homepage share preview is the light horizon, as a still and a video", () => {
  const home = readFileSync(join(dist, "index.html"), "utf8");
  assert.match(home, /<meta property="og:image" content="[^"]*\/og\/home-light\.jpg"/);
  assert.match(home, /<meta property="og:video" content="[^"]*\/og\/home-light\.mp4"/);
  assert.doesNotMatch(home, /og\/home-dark/);
  for (const file of ["home-light.jpg", "home-light.mp4"]) assert.ok(statSync(join(dist, "og", file)).size > 0, file);
});

test("every project and writing page shares its own card, drawn in the homepage style", () => {
  const cardPages = htmlFiles(dist)
    .map((file) => file.slice(dist.length).replace(/(\/index)?\.html$/, ""))
    .filter((route) => /^(projects|writing)(\/|$)/.test(route));
  assert.ok(cardPages.length > 10);
  for (const route of cardPages) {
    const html = readFileSync(join(dist, route, "index.html"), "utf8");
    const slug = route.replaceAll("/", "-");
    assert.match(html, new RegExp(`<meta property="og:image" content="[^"]*/og/${slug}\\.jpg"`), route);
    assert.ok(statSync(join(dist, "og", `${slug}.jpg`)).size > 0, slug);
  }
  const script = readFileSync(new URL("../scripts/og.mjs", import.meta.url), "utf8");
  assert.match(script, /data-horizon=""/);
  assert.match(script, /"Geist Pixel"/);
  assert.match(script, /rotate: \d+deg/);
  assert.doesNotMatch(script, /class="(cm|line|label|meta)\b|fmtDot|rohanth marem \//);
});

test("writing share cards use the cover photos from the substack posts", () => {
  const covers = new URL("../src/assets/writing/substack/", import.meta.url).pathname;
  for (const id of ["16from16", "conversations-with-a-younger-me", "vibecodingsucks"]) {
    assert.ok(statSync(join(covers, `${id}.jpg`)).size > 0, id);
  }
  const script = readFileSync(new URL("../scripts/og.mjs", import.meta.url), "utf8");
  assert.match(script, /src\/assets\/writing\/substack/);
  assert.doesNotMatch(script, /\$\{id\}\.webp/);
});

test("every page with its own share card also shares it as a looping video", () => {
  const cardPages = htmlFiles(dist)
    .map((file) => file.slice(dist.length).replace(/(\/index)?\.html$/, ""))
    .filter((route) => /^(projects|writing)(\/|$)/.test(route));
  for (const route of cardPages) {
    const html = readFileSync(join(dist, route, "index.html"), "utf8");
    const slug = route.replaceAll("/", "-");
    assert.match(html, new RegExp(`<meta property="og:video" content="[^"]*/og/${slug}\\.mp4"`), route);
    assert.match(html, /<meta property="og:video:type" content="video\/mp4"/, route);
    assert.ok(statSync(join(dist, "og", `${slug}.mp4`)).size > 50_000, slug);
  }
  const notFound = readFileSync(join(dist, "404.html"), "utf8");
  assert.match(notFound, /<meta property="og:video" content="[^"]*\/og\/404\.mp4"/);
});

test("the homepage reach-out links are lowercase and the phoebe line says nyc and what was built", () => {
  const html = readFileSync(join(dist, "index.html"), "utf8");
  const reach = html.match(/<p class="reach"[\s\S]*?<\/p>/)[0];
  const names = [...reach.matchAll(/<span class="u[^>]*>([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(names, ["x", "linkedin", "email"]);
  assert.match(html, /phoebe<\/span><\/a> \(\$9m seed\) in nyc — built the agent layer for home healthcare scheduling \+ back-office work; youngest employee<\/li>/);
});
