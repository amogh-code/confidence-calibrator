import { entropy, growth, kl } from "../../engine/flock.ts";
import { clamp } from "../../engine/num.ts";
import { openRoom, space, type Room } from "../room.ts";
import type { Stage } from "../stage.ts";
import { birds, h, pc, s, slider } from "../ui.ts";

const FORKS = 20;
const TOP = 1;
const LOW = -0.4;

/** The best split. The hill is growth per fork; its summit is honesty, and its height is what your doubt leaves you. */
export function splitRoom(stage: Stage, root: HTMLElement, leave: () => void): Room {
  const r = openRoom(stage, root, "sky", 41, leave);
  stage.count(900);
  let truth = 0.8;
  let at = 0.5;
  let solved = false;
  const seen = new Uint8Array(51).fill(0);
  const svg = s("svg", { class: "over", "aria-hidden": "true" });
  const read = h("p", { class: "big" });
  r.el.append(svg, read);
  const grip = h("div", { class: "grip low", role: "slider", tabindex: "0", "aria-label": "Birds sent down the likely road", "aria-valuemin": "50", "aria-valuemax": "100" }, h("i"));
  r.el.append(grip);
  r.tell("Find the best split.", "This road is right 8 times in 10. How much of the flock do you trust to it?");

  let box = { x: 0, y: 0, w: 1, h: 1 };
  const X = (p: number): number => box.x + ((p - 0.5) / 0.5) * box.w;
  const Y = (g: number): number => box.y + ((TOP - clamp(g, LOW, TOP)) / (TOP - LOW)) * box.h;

  /** Birds settle on the parts of the hill you have already walked. */
  const settle = (): void => {
    const cols: { x: number; y: number; h: number }[] = [];
    let area = 0;
    for (let i = 0; i <= 50; i++) {
      if (!seen[i]) continue;
      const p = 0.5 + i / 100;
      const y = Y(growth(Math.min(p, 0.999), truth));
      const hh = Math.max(3, box.y + box.h - y);
      cols.push({ x: X(p), y, h: hh });
      area += hh;
    }
    if (!cols.length) return;
    const n = Math.min(1500, Math.round((area * (box.w / 50)) / (stage.turned ? 62 : 190)) + 40);
    const pts = new Float32Array(n * 2);
    const wide = box.w / 50;
    const crest = Math.round(n * 0.18);
    const cum: number[] = [];
    cols.reduce((q, c, j) => (cum[j] = q + c.h / area), 0);
    // A crisp crest, then birds spread evenly over the slope beneath it.
    for (let k = 0; k < n; k++) {
      const u = k < crest ? (k + 0.5) / crest : (k * 0.7548777) % 1;
      const j = k < crest ? Math.floor(u * cols.length) : Math.max(0, cum.findIndex((q) => q >= u));
      const c = cols[j];
      const across = k < crest ? (u * cols.length) % 1 : ((k * 0.5698403) % 1) * 7.31 % 1;
      pts[2 * k] = c.x + (across - 0.5) * wide;
      pts[2 * k + 1] = k < crest ? c.y : c.y + ((k * 0.5698403) % 1) * (c.h - 2);
    }
    stage.shape(pts, { loose: 0.6, size: 0.8 });
  };

  const draw = (): void => {
    // The words first: they decide how much room is left for the hill.
    const wins = Math.round(FORKS * truth);
    const end = 1000 * 2 ** (wins * Math.log2(2 * Math.min(at, 0.999)) + (FORKS - wins) * Math.log2(2 * (1 - Math.min(at, 0.999))));
    read.replaceChildren(h("b", {}, pc(at)), ` each time. After ${FORKS} forks: `, h("b", {}, end < 1.5 ? "1 bird" : `${birds(end)} birds`));
    const sp = space(r, 8);
    const low = read.offsetHeight;
    box = { x: sp.x + 10, y: sp.y + low + 12, w: sp.w - 20, h: sp.h - low - 74 };
    const g = growth(at, truth);
    const summit = growth(truth, truth);
    const x = X(at);
    const kids: SVGElement[] = [
      s("line", { x1: box.x, x2: box.x + box.w, y1: Y(0), y2: Y(0), class: "level" }),
      s("text", { x: box.x, y: Y(0) + 18 }, "no gain"),
      s("line", { x1: x, x2: x, y1: Y(g), y2: box.y + box.h + 22, class: "stem" }),
      s("circle", { cx: x, cy: Y(g), r: 7, class: "peak" }),
    ];
    if (solved) {
      kids.unshift(s("line", { x1: box.x, x2: box.x + box.w, y1: Y(TOP), y2: Y(TOP), class: "level" }), s("text", { x: box.x, y: Y(TOP) + 18 }, "certain: the flock doubles at every fork"));
      const xs = X(truth);
      kids.push(
        s("line", { x1: xs, x2: xs, y1: Y(TOP) + 2, y2: Y(summit) - 2, class: "gap doubt" }),
        s("text", { x: xs + (truth > 0.8 ? -10 : 10), y: (Y(TOP) + Y(summit)) / 2, class: "tag", "text-anchor": truth > 0.8 ? "end" : "start" }, `doubt ${entropy(truth).toFixed(2)} bits`),
      );
      if (Math.abs(at - truth) > 0.02) {
        const off = Math.min(9.99, kl(truth, at));
        kids.push(s("line", { x1: x, x2: x, y1: Y(summit), y2: Y(g), class: "gap lie" }), s("line", { x1: Math.min(x, xs), x2: Math.max(x, xs), y1: Y(summit), y2: Y(summit), class: "level thin" }), s("text", { x: x + (at > 0.75 ? -10 : 10), y: clamp((Y(summit) + Y(g)) / 2, box.y + 20, box.y + box.h), class: "tag", "text-anchor": at > 0.75 ? "end" : "start" }, `dishonesty ${off.toFixed(2)} bits`));
      }
    }
    svg.replaceChildren(...kids);
    grip.style.transform = `translate(${x}px,${box.y + box.h + 34}px) translate(-50%,-50%)`;
    grip.setAttribute("aria-valuenow", String(Math.round(at * 100)));
    grip.setAttribute("aria-valuetext", read.textContent ?? "");
  };

  const move = (p: number): void => {
    const to = clamp(Math.round(p * 100) / 100, 0.5, 1);
    const a = Math.round((at - 0.5) * 100);
    const b = Math.round((to - 0.5) * 100);
    let fresh = false;
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (!seen[i]) (seen[i] = 1), (fresh = true);
    at = to;
    if (fresh) settle();
    draw();
    if (!solved && seen[Math.round((truth - 0.5) * 100)] && seen.reduce((q, v) => q + v, 0) > 36) solve();
  };
  const solve = (): void => {
    solved = true;
    seen.fill(1);
    r.tell("The summit is the truth.", "Right 8 times in 10, so send 80%. Not all of them. Now move the road.");
    r.foot.replaceChildren(
      slider("How often this road is right", 0.5, 0.98, 0.01, truth, (v) => pc(v), (v) => {
        truth = v;
        draw();
        settle();
      }),
    );
    r.foot.append(
      h("details", { class: "maths" }, h("summary", {}, "The maths"), h("p", {}, "growth = 1 − H(p) − D(p‖s)"), h("p", {}, "H is Shannon's entropy, the doubt nobody can remove. D is the Kullback–Leibler divergence, the price of saying s when the truth is p. It is zero only when s = p."), h("p", {}, "Gamblers call the summit the Kelly bet. Machine learning calls the slope around it log loss.")),
    );
    requestAnimationFrame(() => {
      draw();
      settle();
    });
  };

  let held = false;
  r.el.addEventListener("pointerdown", (e) => {
    if ((e.target as Element).closest("button,label,details,a")) return;
    held = true;
    r.el.setPointerCapture(e.pointerId);
    move(0.5 + (0.5 * (e.clientX - box.x)) / box.w);
  });
  r.el.addEventListener("pointermove", (e) => held && move(0.5 + (0.5 * (e.clientX - box.x)) / box.w));
  for (const k of ["pointerup", "pointercancel"]) r.el.addEventListener(k, () => (held = false));
  grip.addEventListener("keydown", (e) => {
    const d = { ArrowLeft: -0.01, ArrowRight: 0.01, PageDown: -0.1, PageUp: 0.1 }[e.key];
    if (d) {
      e.preventDefault();
      move(at + d);
    }
  });
  r.onsize.push(() => {
    draw();
    settle();
  });
  seen[0] = 1;
  requestAnimationFrame(() => {
    draw();
    settle();
  });
  return r;
}
