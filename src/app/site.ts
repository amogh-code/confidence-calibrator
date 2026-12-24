import { bands } from "./loom.ts";
import { h } from "./ui.ts";

/** The roads along the top of a laptop, or under the thumb on a phone. */
function roads(): void {
  const nav = document.querySelector<HTMLElement>(".roads")!;
  const root = document.documentElement;
  // A big Start on the screen makes the one in the roads step aside.
  const seen = new Set<Element>();
  const big = new IntersectionObserver((es) => {
    for (const e of es) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target);
    root.classList.toggle("near", seen.size > 0);
  });
  document.querySelectorAll(".start-it").forEach((b) => big.observe(b));
  // The first and the last bit of the page belong to the name in the corner.
  const mark = (style: string, on: (inside: boolean) => void): void => {
    const m = h("i", { style: `position:absolute;left:0;width:1px;height:1px;visibility:hidden;${style}`, "aria-hidden": "true" });
    document.body.append(m);
    new IntersectionObserver(([e]) => on(e.isIntersecting || (style.startsWith("top") && e.boundingClientRect.top > 0)), { rootMargin: style.startsWith("top") ? "0px" : "0px 0px 150px" }).observe(m);
  };
  document.body.style.position = "relative";
  mark(`top:${nav.hasAttribute("data-late") ? "88svh" : "120px"}`, (inside) => nav.classList.toggle("low", !inside));
  mark("bottom:0", (inside) => {
    root.classList.toggle("end", inside);
    setTimeout(() => (window as { Amogh?: { refresh(): void } }).Amogh?.refresh(), 90);
  });
}

/** Rows of pictures: the one you point at opens. */
function hung(): void {
  for (const row of document.querySelectorAll<HTMLElement>(".hung")) {
    const all = [...row.children] as HTMLElement[];
    all.forEach((li, i) => {
      li.style.setProperty("--z", String(all.length - i));
      const show = (): void => all.forEach((q) => q.classList.toggle("on", q === li));
      li.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && show());
      li.addEventListener("focusin", show);
    });
  }
}

/** The game is small. Fetch it while they read, so Start is instant. */
function ahead(): void {
  addEventListener("load", () =>
    setTimeout(() => {
      if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
      for (const f of ["play.js", "play.css", "play.html"]) document.head.append(h("link", { rel: "prefetch", href: f }));
    }, 1500),
  );
}

export function site(): void {
  roads();
  hung();
  ahead();
  bands();
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (document.activeElement === document.body || !document.activeElement) document.querySelector<HTMLAnchorElement>("#go")?.click();
  });
}
