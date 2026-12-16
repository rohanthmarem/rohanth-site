// Markdown authoring helpers, shared by .md and .mdx (MDX extends the markdown config).
//
//   ==text==                         → <mark class="hl">text</mark>  (animates in when scrolled to)
//   ==text=={dir=rtl color=accent}   → same, with options (plain .md only: MDX reads `{…}` as code;
//                                       use <Highlight dir="rtl" color="accent"> there)
//   > **sidenote:** text             → <aside class="sidenote">text</aside> (sits in the right margin)
//   <Sidenote>text</Sidenote> (MDX)  → the same
//   a paragraph holding only an x.com/rohanthmarem/status link → a "the tweet" card in the margin
//   text[^1] … [^1]: the note          → a numbered footnote: a small number in the text and the note,
//                                       numbered to match, beside that paragraph in the right margin
//                                       (numbers follow the order of first mention)
//     Margin notes go right AFTER the paragraph they annotate. Both get wrapped in
//     <div class="note-pair">…<div class="note-slot">note</div></div>, so on wide screens the note
//     lines up with the top of its paragraph (and inline below it on narrow ones).
//   a paragraph holding only an image → the image alone, so it can render as a <figure>
//   ![alt](src)⏎_caption_            → the same, with the italic line as the figure's caption

type Node = { type: string; value?: string; children?: Node[]; data?: Record<string, unknown>; [k: string]: unknown };

const HL = /==(?=\S)([^=\n]+?)==(?:\{([^}\n]*)\})?/g;
const HL_KEYS = new Set(["dir", "color", "style", "trigger", "delay"]);

function highlightProps(attrs: string | undefined) {
  const props: Record<string, string | string[]> = { className: ["hl"] };
  for (const pair of (attrs ?? "").trim().split(/\s+/).filter(Boolean)) {
    const [k, v] = pair.split("=");
    if (!HL_KEYS.has(k) || !v) continue;
    if (k === "delay") props.style = `--hl-delay:${Number.parseInt(v, 10) || 0}ms`;
    else props[`data-${k}`] = v;
  }
  return props;
}

function splitHighlights(node: Node): Node[] | null {
  const value = node.value ?? "";
  if (!value.includes("==")) return null;
  const out: Node[] = [];
  let last = 0;
  for (const m of value.matchAll(HL)) {
    if (m.index! > last) out.push({ type: "text", value: value.slice(last, m.index) });
    out.push({
      type: "highlight",
      data: { hName: "mark", hProperties: highlightProps(m[2]) },
      children: [{ type: "text", value: m[1] }],
    });
    last = m.index! + m[0].length;
  }
  if (!out.length) return null;
  if (last < value.length) out.push({ type: "text", value: value.slice(last) });
  return out;
}

function isSidenote(node: Node) {
  if (node.type !== "blockquote") return false;
  const first = node.children?.[0];
  const lead = first?.type === "paragraph" ? first.children?.[0] : undefined;
  const label = lead?.type === "strong" ? lead.children?.[0]?.value : undefined;
  return typeof label === "string" && /^sidenote:?$/i.test(label.trim());
}

function toSidenote(node: Node) {
  const para = node.children![0];
  para.children = para.children!.slice(1);
  const head = para.children[0];
  if (head?.type === "text") head.value = head.value!.replace(/^[:\s]+/, "");
  node.data = { hName: "aside", hProperties: { className: ["sidenote"] } };
}

const isTweet = (node: Node) =>
  node.type === "paragraph" &&
  node.children?.length === 1 &&
  node.children[0].type === "link" &&
  /^https:\/\/(x|twitter)\.com\/rohanthmarem\/status\//.test(String(node.children[0].url ?? ""));

const isMdxSidenote = (node: Node) => node.type === "mdxJsxFlowElement" && node.name === "Sidenote";

// blocks a margin note can sit beside
const PAIRABLE = new Set(["paragraph", "list", "blockquote", "code", "table"]);

const pair = (main: Node, note: Node): Node => ({
  type: "notePair",
  data: { hName: "div", hProperties: { className: ["note-pair"] } },
  children: [main, { type: "noteSlot", data: { hName: "div", hProperties: { className: ["note-slot"] } }, children: [note] }],
});

const textOf = (node: Node): string => node.value ?? (node.children ?? []).map(textOf).join("");

// An image on its own, or an image + line break + an italic caption line (the common
// "![alt](src)  \n_caption_" pattern): returns the image, captioned, so it renders as a <figure>.
function figureImage(para: Node): Node | null {
  if (para.type !== "paragraph") return null;
  const kids = (para.children ?? []).filter((kid) => !(kid.type === "text" && !kid.value?.trim()));
  if (kids.length === 1 && kids[0].type === "image") return kids[0];
  if (kids.length === 3 && kids[0].type === "image" && kids[1].type === "break" && kids[2].type === "emphasis") {
    const caption = textOf(kids[2]).trim();
    if (caption && !kids[0].title) kids[0].title = caption;
    return kids[0];
  }
  return null;
}

function walk(node: Node, parent?: Node) {
  const kids = node.children;
  if (!kids) return;
  for (let i = 0; i < kids.length; i++) {
    const child = kids[i];
    if (child.type === "text" && node.type !== "inlineCode") {
      const parts = splitHighlights(child);
      if (parts) { kids.splice(i, 1, ...parts); i += parts.length - 1; continue; }
    }
    const sidenote = isSidenote(child);
    if (sidenote) toSidenote(child);
    if (isTweet(child)) child.data = { hProperties: { className: ["tweet-note"] } };
    // a margin note joins the block before it (its paragraph), so the two can line up; a second
    // note in a row joins the first one's margin slot
    const prev = kids[i - 1];
    if (sidenote || isMdxSidenote(child) || isTweet(child)) {
      if (prev?.type === "notePair") {
        walk(child, node);
        prev.children![1].children!.push(child);
        kids.splice(i, 1);
        i -= 1;
        continue;
      }
      if (prev && PAIRABLE.has(prev.type) && prev.data?.hName !== "aside" && !isTweet(prev)) {
        walk(child, node);
        kids.splice(i - 1, 2, pair(prev, child));
        i -= 1;
        continue;
      }
    }
    // unwrap image-only (and image + caption) paragraphs
    const image = figureImage(child);
    if (image) kids[i] = image;
    walk(kids[i], node);
  }
  void parent;
}

function collectDefinitions(node: Node, found: Map<string, Node[]>) {
  if (!node.children) return;
  node.children = node.children.filter((child) => {
    if (child.type !== "footnoteDefinition") return true;
    found.set(String(child.identifier), child.children ?? []);
    return false;
  });
  for (const child of node.children) collectDefinitions(child, found);
}

function numberFootnotes(tree: Node) {
  const definitions = new Map<string, Node[]>();
  collectDefinitions(tree, definitions);
  const numbers = new Map<string, number>();

  const marker = (n: number, first: boolean): Node => ({
    type: "footnoteMarker",
    data: { hName: "sup", hProperties: { className: ["fn-ref"] } },
    children: [{
      type: "link",
      url: `#fn-${n}`,
      data: { hProperties: { className: ["fn-link"], id: first ? `fnref-${n}` : undefined, "aria-describedby": `fn-${n}` } },
      children: [{ type: "text", value: String(n) }],
    }],
  });

  const note = (n: number, body: Node[]): Node => ({
    type: "footnote",
    data: { hName: "aside", hProperties: { className: ["sidenote", "footnote"], id: `fn-${n}`, role: "note" } },
    children: [
      { type: "link", url: `#fnref-${n}`, data: { hProperties: { className: ["fn-num"], "aria-label": `Back to where note ${n} is mentioned` } }, children: [{ type: "text", value: String(n) }] },
      ...body,
    ],
  });

  const replaceReferences = (node: Node, notes: Node[]) => {
    if (!node.children) return;
    node.children = node.children.map((child) => {
      if (child.type !== "footnoteReference") return child;
      const id = String(child.identifier);
      const body = definitions.get(id);
      if (!body) return { type: "text", value: `[^${id}]` };
      const known = numbers.get(id);
      if (known) return marker(known, false);
      const n = numbers.size + 1;
      numbers.set(id, n);
      notes.push(note(n, body));
      return marker(n, true);
    });
    for (const child of node.children) replaceReferences(child, notes);
  };

  const blocks: Node[] = [];
  for (const block of tree.children ?? []) {
    const notes: Node[] = [];
    replaceReferences({ type: "holder", children: [block] }, notes);
    if (!notes.length) blocks.push(block);
    else if (PAIRABLE.has(block.type)) {
      const paired = pair(block, notes[0]);
      paired.children![1].children!.push(...notes.slice(1));
      blocks.push(paired);
    } else blocks.push(block, ...notes);
  }
  tree.children = blocks;
}

export function remarkSite() {
  return (tree: Node) => {
    numberFootnotes(tree);
    walk(tree);
  };
}
