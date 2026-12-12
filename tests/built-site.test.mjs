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

test("sidebar, footer and card title links all use the drawn underline", () => {
  for (const { file, html } of pages()) {
    const nav = html.match(/<nav class="side-nav[\s\S]*?<\/nav>/)?.[0];
    const footer = html.match(/<footer class="site-footer[\s\S]*?<\/footer>/)?.[0];
    for (const block of [nav, footer]) {
      if (!block) continue;
      for (const link of block.match(/<a[^>]*>[\s\S]*?<\/a>/g) ?? []) assert.match(link, /class="u [^"]*u-in-out/, `${file}: ${link.slice(0, 120)}`);
    }
  }
  const projects = readFileSync(join(dist, "projects/index.html"), "utf8");
  assert.match(projects, /<h2[^>]*><span class="u u-in-out[^"]*"/);
});

test("project cards show the year where the link was, with no overlay tag or url", () => {
  const html = readFileSync(join(dist, "projects/index.html"), "utf8");
  assert.doesNotMatch(html, /class="tag"/);
  assert.doesNotMatch(html, /class="destination/);
  assert.doesNotMatch(html, /write-up →|↗/);
  const cards = (html.match(/<a[^>]*class="card[^"]*"[\s\S]*?<\/a>/g) ?? []).filter((card) => card.includes("class=\"ph"));
  assert.ok(cards.length > 0);
  for (const card of cards) assert.match(card, /<h2[^>]*><span[^>]*>[^<]+<\/span><time class="year[^"]*"[^>]*>\d{4}<\/time><\/h2>/);
});

test("alphabot is gone from the projects page", () => {
  const html = readFileSync(join(dist, "projects/index.html"), "utf8");
  assert.doesNotMatch(html, /alphabot|discord bot/i);
});

test("footer link labels are all lowercase", () => {
  for (const file of htmlFiles(dist)) {
    const footer = readFileSync(file, "utf8").match(/<footer class="site-footer[\s\S]*?<\/footer>/)?.[0];
    if (!footer) continue;
    const labels = [...footer.matchAll(/<li[^>]*>\s*<a[^>]*>([\s\S]*?)<\/a>/g)].map((match) => match[1].replace(/<[^>]+>/g, "").trim());
    assert.ok(labels.length > 0, file);
    for (const label of labels) assert.equal(label, label.toLowerCase(), `${file}: ${label}`);
  }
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
  const main = mainOf(readFileSync(join(dist, "projects/index.html"), "utf8"));
  const list = main.match(/<ul[^>]*aria-label="Projects"[^>]*>([\s\S]*?)<\/ul>/)?.[1];
  assert.ok(list, "Use a reading list for projects");
  const rows = list.match(/<li\b[\s\S]*?<\/li>/g) ?? [];
  assert.equal(rows.length, readdirSync(join(dist, "projects"), { withFileTypes: true }).filter(entry => entry.isDirectory()).length);
  for (const row of rows) {
    assert.match(row, /<a [^>]*href="[^"]+"[^>]*>\s*<div[^>]*>\s*<h2[\s\S]*?<p[^>]*>[^<]+<\/p>[\s\S]*?<img [^>]*\salt(?:="")?(?=[\s>])[^>]*>[\s\S]*?<\/a>/);
  }
});
