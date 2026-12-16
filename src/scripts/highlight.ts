const BAND_OVERHANG = 5;

type Line = { left: number; right: number; middle: number };

function linesOf(mark: HTMLElement): Line[] {
  const lines: Line[] = [];
  for (const rect of mark.getClientRects()) {
    if (!rect.width) continue;
    const middle = rect.top + rect.height / 2;
    const sameLine = lines.find((line) => Math.abs(line.middle - middle) < rect.height / 2);
    if (sameLine) {
      sameLine.left = Math.min(sameLine.left, rect.left);
      sameLine.right = Math.max(sameLine.right, rect.right);
    } else lines.push({ left: rect.left, right: rect.right, middle });
  }
  return lines;
}

function lineHeightOf(mark: HTMLElement): number {
  const style = getComputedStyle(mark);
  const declared = Number.parseFloat(style.lineHeight);
  return Number.isFinite(declared) ? declared : Number.parseFloat(style.fontSize) * 1.5;
}

export function paintHighlights(host: HTMLElement) {
  const marks = [...host.querySelectorAll<HTMLElement>("mark.hl")];
  if (!marks.length) return;

  const layer = document.createElement("div");
  layer.className = "hl-layer";
  layer.setAttribute("aria-hidden", "true");
  host.classList.add("has-hl-layer");
  host.prepend(layer);

  const groups = new Map<HTMLElement, HTMLElement>();
  for (const mark of marks) {
    const group = document.createElement("div");
    group.className = "hl-group";
    const colour = mark.style.getPropertyValue("--hl-color") || (mark.dataset.color === "accent" ? "var(--hl-accent)" : "");
    if (colour) group.style.setProperty("--hl-fill", colour);
    if (mark.style.getPropertyValue("--hl-delay")) group.style.setProperty("--hl-delay", mark.style.getPropertyValue("--hl-delay"));
    layer.append(group);
    groups.set(mark, group);
    mark.classList.add("is-painted");
    const syncShown = () => group.classList.toggle("is-on", mark.classList.contains("is-on"));
    new MutationObserver(syncShown).observe(mark, { attributes: true, attributeFilter: ["class"] });
    syncShown();
  }

  const layout = () => {
    const frame = host.getBoundingClientRect();
    for (const [mark, group] of groups) {
      const height = lineHeightOf(mark);
      const bands = linesOf(mark).map((line) => {
        const band = document.createElement("i");
        const left = line.left - frame.left - BAND_OVERHANG;
        band.style.left = `${left}px`;
        band.style.top = `${line.middle - frame.top - height / 2}px`;
        band.style.width = `${line.right - line.left + BAND_OVERHANG * 2}px`;
        band.style.height = `${height}px`;
        band.style.backgroundSize = `${frame.width}px 100%`;
        band.style.backgroundPosition = `${-left}px 0`;
        return band;
      });
      group.replaceChildren(...bands);
    }
  };

  let frame = 0;
  const queueLayout = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; layout(); });
  };
  layout();
  new ResizeObserver(queueLayout).observe(host);
  document.fonts?.ready.then(queueLayout);
}
