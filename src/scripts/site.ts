// Site-wide behaviour, bundled once and shared by every page (~2KB).
//   mark.hl                 highlight sweeps in when scrolled into view

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

function inView(els: Iterable<Element>, fn: (el: Element) => void, threshold = 0.6) {
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); fn(e.target); }
    },
    { threshold },
  );
  for (const el of els) io.observe(el);
}

/* ── highlights ─────────────────────────────────────────────── */
const marks = document.querySelectorAll<HTMLElement>("mark.hl");
if (reduce) marks.forEach((m) => m.classList.add("is-on"));
else {
  marks.forEach((m) => {
    if (m.dataset.trigger === "hover") {
      m.addEventListener("pointerenter", () => m.classList.add("is-on"));
      m.addEventListener("pointerleave", () => m.classList.remove("is-on"));
    } else if (m.dataset.trigger === "auto") requestAnimationFrame(() => m.classList.add("is-on"));
  });
  inView([...marks].filter((m) => !m.dataset.trigger || m.dataset.trigger === "inView"), (m) => m.classList.add("is-on"), 0.9);
}
