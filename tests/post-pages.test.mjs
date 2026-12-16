import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dist = new URL("../dist/", import.meta.url).pathname;
const postsIn = (section) => readdirSync(join(dist, section), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => ({ file: `${section}/${entry.name}`, html: readFileSync(join(dist, section, entry.name, "index.html"), "utf8") }));
const posts = [...postsIn("writing"), ...postsIn("projects")];
const frameOf = (html) => html.match(/<div class="frame[\s\S]*?<\/main>/)[0];
const mastOf = (html) => html.match(/<header class="mast[\s\S]*?<\/header>/)[0];

test("there are post pages to check", () => {
  assert.ok(postsIn("writing").length > 0);
  assert.ok(postsIn("projects").length > 0);
});

test("a post opens with only its title, description and one quiet line of facts", () => {
  for (const { file, html } of posts) {
    const mast = mastOf(html);
    assert.match(mast, /<h1[^>]*>[^<]+<\/h1>\s*<p class="deck"/, file);
    assert.match(mast, /<div class="meta[^"]*"[^>]*>\s*<time/, file);
    assert.doesNotMatch(mast, /eyebrow|byline|By Rohanth/, file);
  }
});

test("posts carry no progress bar, stats box, end mark or boxed buttons", () => {
  for (const { file, html } of posts) {
    assert.doesNotMatch(frameOf(html), /class="progress"|class="stats"|class="endmark|class="project-link|toc-label|more-date/, file);
  }
});

test("the sidebar of a post holds its contents list and nothing else", () => {
  for (const { file, html } of posts) {
    const extra = html.match(/<div class="side-extra[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/aside>/)?.[1] ?? "";
    const withoutToc = extra.replace(/<nav class="post-sidebar[\s\S]*?<\/nav>/, "").trim();
    assert.equal(withoutToc, "", file);
    assert.doesNotMatch(extra, /words|posted|tags/, file);
  }
});

test("newer and older links are plain titles", () => {
  const more = posts.map(({ html }) => html.match(/<nav class="more[\s\S]*?<\/nav>/)?.[0]).filter(Boolean);
  assert.ok(more.length > 0);
  for (const nav of more) {
    assert.doesNotMatch(nav, /<time|←|→/);
    assert.match(nav, /class="more-title"><span class="u u-in-out/);
  }
});

test("a project lead image has no caption repeating the title", () => {
  for (const { file, html } of postsIn("projects")) {
    const lead = html.match(/<figure class="fig lead-figure[\s\S]*?<\/figure>/)?.[0];
    if (lead) assert.doesNotMatch(lead, /<figcaption/, file);
  }
});

test("post styles keep figures in the reading column and draw no cards", () => {
  const source = readFileSync(new URL("../src/layouts/Post.astro", import.meta.url), "utf8");
  const styles = source.slice(source.indexOf("<style"));
  assert.doesNotMatch(styles, /box-shadow|figure\.fig \{[^}]*100cqw/);
  assert.match(styles, /\.post \.prose figure\.fig \{ width: 100%/);
});

test("highlights are a blurred gradient layer behind the text, one band per line", () => {
  const styles = readFileSync(new URL("../src/styles/global.css", import.meta.url), "utf8");
  assert.match(styles, /\.hl-layer \{[^}]*z-index: -1;[^}]*filter: blur\(\d+px\)/);
  assert.match(styles, /--hl-gradient: linear-gradient\(90deg, #[0-9a-f]{6}, #[0-9a-f]{6} \d+%, #[0-9a-f]{6}\);/);
  assert.doesNotMatch(styles.match(/mark\.hl \{[^}]*\}/)[0], /box-shadow|linear-gradient|background-size/);
  const script = readFileSync(new URL("../src/scripts/highlight.ts", import.meta.url), "utf8");
  assert.match(script, /band\.style\.height = `\$\{height\}px`/, "each band is a full line tall, so lines join into one block");
  assert.match(script, /getClientRects/);
  const post = readFileSync(new URL("../src/scripts/post.ts", import.meta.url), "utf8");
  assert.match(post, /paintHighlights\(prose\)/);
  const stops = styles.match(/--hl-gradient: [^;]*;/)[0].match(/#[0-9a-f]{6}/g);
  for (const stop of stops) {
    const channels = [1, 3, 5].map((at) => Number.parseInt(stop.slice(at, at + 2), 16));
    assert.ok(Math.min(...channels) >= 0xc8, `gradient stop ${stop} is pale`);
  }
});

test("margin notes shown inline on phones have no rule beside them", () => {
  const source = readFileSync(new URL("../src/layouts/Post.astro", import.meta.url), "utf8");
  const rules = source.match(/[^\n]*:is\(aside\.sidenote, \.tweet-note\)[^\n]*/g);
  assert.ok(rules.length > 0);
  for (const rule of rules) assert.doesNotMatch(rule, /border/);
});
