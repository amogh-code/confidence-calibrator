import { clamp } from "../engine/num.ts";
import { factor, STRAY } from "../engine/flock.ts";
import { PAIRS, type WayName } from "./cloth.ts";
import { calm, type Stage } from "./stage.ts";
import { birds, buzz, drawn, h, roll, wait } from "./ui.ts";

export interface Fork {
  ask: string;
  names: [string, string];
  values?: [string, string];
  answer: 0 | 1;
  cloth?: [WayName, WayName];
  seed?: number;
  /** The one big sentence on the first screen. */
  hero?: string;
  /** Show something first (the bird-counting room flashes two flocks). */
  before?: () => Promise<void>;
  /** Text on the button that leaves this fork. */
  next?: string;
  /** Say in words what just happened to the birds. For the first few forks only. */
  tell?: boolean;
  /** Do not touch the flock's size: this fork is an illustration. */
  dry?: boolean;
}
export interface Flown {
  /** Share of the flock sent to the first side. */
  first: number;
  /** Share sent to the side you leaned to: how sure you said you were. */
  c: number;
  right: boolean;
  flock: number;
}

const measure = document.createElement("canvas").getContext("2d")!;
/** Best ways to break a name over one, two or three lines, with the width of the widest line at 1px type. */
function lines(name: string): { text: string[]; w: number }[] {
  measure.font = '700 100px "Anek Latin", sans-serif';
  const words = name.split(" ");
  const out: { text: string[]; w: number }[] = [];
  for (let k = 1; k <= Math.min(3, words.length); k++) {
    let best: { text: string[]; w: number } | null = null;
    const go = (from: number, left: number, acc: string[]): void => {
      if (left === 1) {
        const text = [...acc, words.slice(from).join(" ")];
        const w = Math.max(...text.map((t) => measure.measureText(t).width)) / 100;
        if (!best || w < best.w) best = { text, w };
        return;
      }
      for (let i = from + 1; i <= words.length - left + 1; i++) go(i, left - 1, [...acc, words.slice(from, i).join(" ")]);
    };
    go(0, k, []);
    if (best) out.push(best);
  }
  return out;
}

/** The split: two roads, one flock, and a frayed seam you push with a finger. */
export class ForkView {
  readonly el: HTMLElement;
  readonly tally: HTMLElement;
  private stage: Stage;
  private ask = h("h1", { class: "ask" });
  private sub = h("p", { class: "sub" });
  private times = h("p", { class: "times", "aria-hidden": "true" });
  private dots = h("ol", { class: "dots", "aria-hidden": "true" });
  private sides: { box: HTMLElement; name: HTMLElement; pct: HTMLElement; val: HTMLElement; fit: { text: string[]; w: number }; now: { x: number; y: number; k: number } }[];
  private grip: HTMLElement;
  private go: HTMLButtonElement;
  private say = h("p", { class: "vh", "aria-live": "polite" });
  private open = false;
  private touched = false;
  private flock = 1000;
  private done: (() => void) | null = null;
  private raf = 0;
  private leaning = 0;
  private keys: (e: KeyboardEvent) => void = () => {};
  /** What the names were last laid out for. Nothing moves, nothing is measured. */
  private laid = "";
  private notch = 5;

  constructor(stage: Stage) {
    this.stage = stage;
    this.tally = h("strong", {}, "1,000");
    this.sides = [0, 1].map((i) => {
      const name = h("span", { class: "name" });
      const pct = h("span", { class: "pct" });
      const val = h("span", { class: "val" });
      return { box: h("div", { class: `side s${i}` }, name, pct, val), name, pct, val, fit: { text: [""], w: 1 }, now: { x: 0, y: 0, k: 1 } };
    });
    this.grip = h("div", { class: "grip", role: "slider", tabindex: "0", "aria-label": "Split the flock", "aria-valuemin": "0", "aria-valuemax": "100" }, h("i"));
    this.go = h("button", { class: "go", type: "button", "data-touch": true, onclick: () => this.press() }, "Fly");
    this.el = h(
      "div",
      { class: "fork" },
      h("header", {}, this.ask, this.sub),
      h("div", { class: "count" }, this.tally, h("span", {}, "birds"), this.times),
      this.dots,
      this.sides[0].box,
      this.sides[1].box,
      this.grip,
      this.go,
      h("p", { class: "keys", "aria-hidden": "true" }, h("kbd", { class: "ar" }), h("kbd", { class: "ar r" }), " split ", h("kbd", {}, "Enter"), " fly"),
      this.say,
    );
    this.listen();
  }

  mount(root: HTMLElement): void {
    root.append(this.el);
    addEventListener("keydown", this.keys);
    const loop = (): void => {
      this.raf = requestAnimationFrame(loop);
      this.place();
    };
    cancelAnimationFrame(this.raf);
    loop();
  }
  unmount(): void {
    cancelAnimationFrame(this.raf);
    removeEventListener("keydown", this.keys);
    this.el.remove();
    this.done = null;
  }

  private listen(): void {
    const st = this.stage;
    let from: { x: number; y: number; seam: number; id: number; moved: boolean } | null = null;
    this.el.addEventListener("pointerdown", (e) => {
      if (!this.open || (e.target as Element).closest("button, a")) return;
      from = { x: e.clientX, y: e.clientY, seam: st.seam.to, id: e.pointerId, moved: false };
      this.el.setPointerCapture(e.pointerId);
    });
    this.el.addEventListener("pointermove", (e) => {
      if (!from || e.pointerId !== from.id) return;
      const d = st.turned ? (e.clientY - from.y) / st.h : (e.clientX - from.x) / st.w;
      if (!from.moved && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 7) return;
      from.moved = true;
      this.set(from.seam + d);
    });
    const up = (e: PointerEvent): void => {
      if (!from || e.pointerId !== from.id) return;
      // A tap leans towards whatever you tapped, a bit more each time.
      if (!from.moved && e.type === "pointerup") {
        const at = st.turned ? e.clientY / st.h : e.clientX / st.w;
        const first = at < st.seam.x;
        const p = first ? st.seam.to : 1 - st.seam.to;
        const q = p < 0.5 ? 0.5 : p + (1 - p) * 0.45;
        this.set(first ? q : 1 - q);
      }
      from = null;
    };
    this.el.addEventListener("pointerup", up);
    this.el.addEventListener("pointercancel", up);
    this.keys = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as Element).closest?.("a, summary, input, button:not(.go)")) return;
      const step = { ArrowLeft: -0.02, ArrowUp: -0.02, ArrowRight: 0.02, ArrowDown: 0.02, PageUp: -0.1, PageDown: 0.1, Home: -1, End: 1 }[e.key];
      if (step && this.open) {
        e.preventDefault();
        this.set(st.seam.to + step);
      }
      if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
        e.preventDefault();
        this.press();
      }
    };
  }

  private set(p: number): void {
    const st = this.stage;
    p = clamp(p, STRAY, 1 - STRAY);
    if (Math.abs(p - 0.5) < 0.012) p = 0.5;
    st.seam.to = p;
    st.split = p;
    st.fray.to = 4 * p * (1 - p);
    this.leaning = p;
    // On a phone every ten points is a small click under the thumb.
    const notch = Math.round(p * 10);
    if (notch !== this.notch) buzz(4);
    this.notch = notch;
    if (!this.touched) {
      this.touched = true;
      this.el.classList.add("touched");
    }
    this.label();
  }

  private label(): void {
    const p = this.leaning;
    [p, 1 - p].forEach((q, i) => (this.sides[i].pct.textContent = q > 0.994 ? "99.9%" : q < 0.006 ? "0.1%" : `${Math.round(q * 100)}%`));
    const i = p >= 0.5 ? 0 : 1;
    this.grip.setAttribute("aria-valuenow", String(Math.round(p * 100)));
    this.grip.setAttribute("aria-valuetext", p === 0.5 ? "Half and half" : `${Math.round((i ? 1 - p : p) * 100)}% to ${this.sides[i].name.textContent}`);
  }

  private press(): void {
    const f = this.done;
    this.done = null;
    f?.();
  }

  /** Puts the names where their cloth is, as wide and as heavy as the share they were given. */
  private place(): void {
    const st = this.stage;
    const { w, h: H } = st;
    const seam = clamp(st.seam.x, 0, 1);
    const key = `${seam.toFixed(4)} ${w} ${H} ${this.el.className} ${this.ask.textContent} ${this.sub.textContent} ${this.sides[0].name.textContent}`;
    if (key === this.laid) return;
    this.laid = key;
    const head = this.el.querySelector("header")!.getBoundingClientRect();
    const S = st.turned ? H : w;
    const top = st.turned ? Math.max(head.bottom, 64) + 6 : head.bottom;
    const foot = H < 520 ? 58 : 92;
    const boxes: number[] = [0, 0];
    this.sides.forEach((q, i) => {
      const share = i ? 1 - seam : seam;
      const lean = clamp((share - 0.1) / 0.8, 0, 1);
      const width = 78 + 47 * lean;
      const weight = 420 + 380 * lean;
      const wf = 0.76 + 0.46 * lean;
      const n = q.fit.text.length;
      const room = st.turned ? w - 40 : Math.max(70, share * w - 56);
      const cap = st.turned ? 22 + 44 * lean : 20 + Math.min(150, w * 0.1) * lean;
      const tall = st.turned ? Math.max(40, H * 0.15) : H * 0.24;
      const px = Math.max(st.turned ? 17 : 15, Math.min(cap, room / (q.fit.w * wf), tall / (n * 0.92)));
      q.name.style.cssText = `font-size:${px.toFixed(1)}px;font-variation-settings:"wdth" ${width.toFixed(0)},"wght" ${weight.toFixed(0)}`;
      const pp = st.turned ? 17 + 15 * lean : 18 + 30 * lean;
      q.pct.style.fontSize = `${pp.toFixed(1)}px`;
      const bh = q.box.offsetHeight;
      const bw = q.box.offsetWidth;
      boxes[i] = bh;
      let x: number;
      let y: number;
      if (st.turned) {
        x = w / 2;
        y = i ? H - foot - bh / 2 : top + bh / 2;
      } else {
        const mid = i ? (seam * w + w) / 2 : (seam * w) / 2;
        x = clamp(mid, bw / 2 + 18, w - bw / 2 - 18);
        y = H - foot - 8 - bh / 2;
      }
      q.box.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
    });
    if (st.turned) st.zone = { from: top + boxes[0] + 14, to: H - foot - boxes[1] - 14, a: 14, b: w - 14 };
    else st.zone = { from: st.hem * 0.85, to: w - st.hem * 0.85, a: Math.max(head.bottom + 10, H < 520 ? 0 : H * 0.2), b: H - foot - Math.max(boxes[0], boxes[1]) - 20 };
    const at = clamp(seam, 0.035, 0.965) * S;
    this.grip.style.transform = st.turned ? `translate(${w - 46}px,${clamp(at, 70, H - 130)}px) translate(-50%,-50%) rotate(90deg)` : `translate(${at}px,${(st.zone.a + st.zone.b) / 2}px) translate(-50%,-50%)`;
  }

  private headline(f: Fork): void {
    this.ask.textContent = f.hero ?? f.ask;
    this.sub.textContent = f.hero ? f.ask : "";
    this.el.classList.toggle("hero", !!f.hero);
  }

  /** The route so far: one mark for each fork. */
  route(n: number, past: boolean[]): void {
    this.dots.replaceChildren(...Array.from({ length: n }, (_, i) => h("li", { class: i < past.length ? (past[i] ? "ok" : "no") : i === past.length ? "now" : "" })));
  }

  async play(f: Fork, flock: number, i = 0): Promise<Flown> {
    const st = this.stage;
    const cloth = f.cloth ?? PAIRS[i % PAIRS.length];
    const seed = f.seed ?? 3 + i * 7;
    this.flock = flock;
    this.open = false;
    this.touched = false;
    this.el.classList.remove("touched", "told");
    this.times.textContent = "";
    this.tally.textContent = birds(flock);
    this.go.textContent = "Fly";

    // The road you took covers everything, and the next pair of cloths comes in behind it.
    const quick = calm.matches || !!f.hero;
    if (!quick) {
      const kept = st.seam.x > 0.5 ? 0 : 1;
      this.el.classList.add("moving");
      st.weave(kept ? 0 : 1, cloth[kept ? 0 : 1], seed + (kept ? 0 : 5));
      st.seam.to = kept ? 1.15 : -0.15;
      st.fray.to = 1;
      await wait(430);
      st.weave(kept as 0 | 1, cloth[kept], seed + (kept ? 5 : 0));
    } else {
      st.weave(0, cloth[0], seed);
      st.weave(1, cloth[1], seed + 5);
      st.seam.set(0.5);
    }
    this.headline(f);
    f.names.forEach((n, j) => {
      const q = this.sides[j];
      const all = lines(n);
      const half = st.turned ? st.w - 40 : st.w / 2 - 60;
      const tall = st.turned ? st.h * 0.13 : st.h * 0.2;
      const cap = st.turned ? 46 : Math.min(110, st.w * 0.07);
      const size = (a: { text: string[]; w: number }): number => Math.min(cap, half / a.w, tall / (a.text.length * 0.92));
      q.fit = all.reduce((a, b) => (size(b) > size(a) * 1.12 ? b : a));
      q.name.replaceChildren(...q.fit.text.flatMap((t, k) => (k ? [h("br"), t] : [t])));
      q.val.textContent = "";
    });
    st.free();
    st.reshuffle();
    st.count(drawn(flock, st.w < 700));
    this.leaning = 0.5;
    st.split = 0.5;
    st.seam.to = 0.5;
    st.fray.to = 1;
    this.label();
    this.el.classList.remove("moving");
    if (f.before) await f.before();
    this.open = true;
    if (!f.hero) this.grip.focus({ preventScroll: true });

    await new Promise<void>((r) => (this.done = r));
    this.open = false;
    const first = this.leaning;
    const lean = first >= 0.5 ? 0 : 1;
    const c = lean ? 1 - first : first;
    const right = lean === f.answer;
    const after = f.dry ? flock : Math.max(1, flock * factor(f.answer ? 1 - first : first, true));

    // ---- the truth ----
    this.el.classList.add("told");
    buzz(right ? 12 : [18, 40, 30]);
    const win = f.answer;
    this.el.dataset.won = String(win);
    if (f.values) f.values.forEach((v, j) => (this.sides[j].val.textContent = v));
    if (f.tell) {
      const home = Math.round(flock * (win ? 1 - first : first));
      this.sub.replaceChildren(h("b", {}, birds(home)), ` flew to ${f.names[win]} and doubled. `, h("b", {}, birds(Math.round(flock) - home)), " are lost.");
    }
    st.fray.to = 0.12;
    st.lose(win ? 0 : 1);
    st.split = win ? 0 : 1;
    st.seam.to = win ? 0.17 : 0.83;
    this.times.textContent = f.dry ? "" : `×${factor(win ? 1 - first : first, true) < 0.095 ? factor(win ? 1 - first : first, true).toFixed(3) : factor(win ? 1 - first : first, true).toFixed(2)}`;
    this.times.classList.toggle("up", after >= flock);
    roll(this.tally, flock, after);
    await wait(calm.matches ? 0 : 260);
    if (f.dry) st.count(st.n);
    else st.count(drawn(after, st.w < 700));
    this.say.textContent = `${f.names[win]}. ${f.values ? `${f.values[0]} against ${f.values[1]}. ` : ""}${birds(after)} birds.`;
    this.go.textContent = f.next ?? "Next";
    this.go.focus({ preventScroll: true });
    this.flock = after;
    await wait(calm.matches ? 0 : 200);
    await new Promise<void>((r) => (this.done = r));
    return { first, c, right, flock: this.flock };
  }
}
