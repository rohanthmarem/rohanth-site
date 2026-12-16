import { test } from "node:test";
import assert from "node:assert/strict";
import { createMarkdownProcessor } from "@astrojs/markdown-remark";
import { remarkSite } from "../src/plugins/remark.ts";

const processor = await createMarkdownProcessor({ remarkPlugins: [remarkSite] });
const render = async (markdown) => (await processor.render(markdown)).code;

const twoNotes = `First claim.[^source] Second claim.[^aside]

A paragraph with no notes.

Later, the first source again.[^source]

[^aside]: The second note.
[^source]: The first note, with a [link](https://example.com).
`;

test("footnotes are numbered in the order they are first mentioned", async () => {
  const html = await render(twoNotes);
  const refs = [...html.matchAll(/<sup class="fn-ref"><a href="#fn-(\d+)"[^>]*>(\d+)<\/a><\/sup>/g)].map((match) => [match[1], match[2]]);
  assert.deepEqual(refs, [["1", "1"], ["2", "2"], ["1", "1"]]);
  assert.match(html, /<aside class="sidenote footnote" id="fn-1"[^>]*><a href="#fnref-1" class="fn-num"[^>]*>1<\/a><p>The first note/);
  assert.match(html, /<aside class="sidenote footnote" id="fn-2"[^>]*><a href="#fnref-2" class="fn-num"[^>]*>2<\/a><p>The second note/);
});

test("each note sits in the margin slot of the paragraph that mentions it", async () => {
  const html = await render(twoNotes);
  const pairs = html.match(/<div class="note-pair">[\s\S]*?<\/div><\/div>/g) ?? [];
  assert.equal(pairs.length, 1);
  assert.match(pairs[0], /^<div class="note-pair"><p>First claim[\s\S]*<div class="note-slot"><aside[^>]*id="fn-1"[\s\S]*<aside[^>]*id="fn-2"/);
});

test("a note mentioned twice is written once and links back to its first mention", async () => {
  const html = await render(twoNotes);
  assert.equal(html.match(/id="fn-1"/g).length, 1);
  assert.equal(html.match(/id="fnref-1"/g).length, 1);
  assert.ok(html.indexOf('id="fnref-1"') < html.indexOf("Second claim"));
});

test("no footnote list is left at the bottom of the page", async () => {
  const html = await render(twoNotes);
  assert.doesNotMatch(html, /data-footnotes|class="footnotes"|user-content-fn/);
});

test("a mention with no matching note stays as written", async () => {
  const html = await render("Dangling.[^missing]\n");
  assert.match(html, /Dangling\.\[\^missing\]/);
  assert.doesNotMatch(html, /fn-ref/);
});

test("a note mentioned inside a list lands beside that list", async () => {
  const html = await render("- one[^a]\n- two\n\n[^a]: About one.\n");
  assert.match(html, /<div class="note-pair"><ul>[\s\S]*<\/ul><div class="note-slot"><aside[^>]*id="fn-1"/);
});

test("unnumbered sidenotes still work next to numbered footnotes", async () => {
  const html = await render("Claim.[^a]\n\n> **sidenote:** plain aside\n\n[^a]: Numbered.\n");
  assert.match(html, /<div class="note-slot"><aside class="sidenote footnote" id="fn-1"[\s\S]*?<\/aside><aside class="sidenote">\s*<p>plain aside<\/p>\s*<\/aside><\/div><\/div>/);
  assert.equal(html.match(/class="fn-num"/g).length, 1);
});
