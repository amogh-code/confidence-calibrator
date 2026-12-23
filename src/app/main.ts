import bankJson from "../bank/bank.json" with { type: "json" };
import crowd from "../bank/crowd.json" with { type: "json" };
import { flight, pair, type Question, type Table } from "../bank/questions.ts";
import { fitCurve, type Curve } from "../engine/curve.ts";
import { factor, honestFlight } from "../engine/flock.ts";
import { clamp, Rng } from "../engine/num.ts";
import { PAIRS, type WayName } from "./cloth.ts";
import { ForkView } from "./fork.ts";
import { weaveInto } from "./loom.ts";
import type { Room } from "./room.ts";
import { examRoom } from "./rooms/exam.ts";
import { planeRoom } from "./rooms/plane.ts";
import { rareRoom } from "./rooms/rare.ts";
import { ringsRoom } from "./rooms/rings.ts";
import { splitRoom } from "./rooms/split.ts";
import { calm, Stage } from "./stage.ts";
import { forget, memory, save } from "./store.ts";
import { birds, drawn, h, pc, s, wait, whole } from "./ui.ts";

declare global {
  interface Window {
    Amogh?: { tuck(on?: boolean): void; refresh(): void };
    flock?: unknown;
  }
}

const bank = bankJson as unknown as Table[];
const play = document.getElementById("play")!;
const ground = document.getElementById("ground")!;
let stage: Stage;
let room: Room | null = null;
let run = 0;
/** The last flight, kept so a single fork can be flown again with a different split. */
let last: { q: Question; first: number }[] = [];
let landed: { flock: number; forks: number } | null = null;

// The first flight is the same for everyone: three easy, three fair, four where the famous one is wrong.
const FIRST = (): Question[] => [
  pair(bank, "population", "Canada", "Kenya"),
  pair(bank, "web", "Facebook", "YouTube"),
  pair(bank, "north", "New York", "Rome"),
  pair(bank, "density", "Lead", "Gold"),
  pair(bank, "delhi", "Kolkata", "Kabul"),
  pair(bank, "founded", "Nintendo", "Ford"),
  pair(bank, "tower", "The Shard", "Eiffel Tower"),
  pair(bank, "born", "Julius Caesar", "Cleopatra"),
  pair(bank, "moon", "Mercury", "Titan"),
  pair(bank, "river", "Danube", "Ganges"),
];

function mode(m: "play" | "hub"): void {
  document.body.dataset.mode = m;
  ground.hidden = m === "play";
  document.documentElement.scrollTop = 0;
  tuck();
  setTimeout(() => window.Amogh?.refresh(), 60);
}
/** On a phone the credit steps aside while you play, so it never sits under a button. */
function tuck(): void {
  const opening = !location.hash.slice(1) && !memory.home.length && !last.length;
  window.Amogh?.tuck(document.body.dataset.mode === "play" && stage.w < 700 && !opening);
}
function close(): void {
  run++;
  if (room) {
    room.alive = false;
    room.onleave.forEach((f) => f());
    room = null;
  }
  stage.tick = null;
  stage.shown = true;
  stage.free();
  play.replaceChildren();
}
const out = (label = "All rooms"): HTMLElement => h("a", { class: "out", href: "#rooms" }, label);

// ---------- flying ----------

async function fly(qs: Question[], long: boolean): Promise<void> {
  close();
  const me = run;
  mode("play");
  const v = new ForkView(stage);
  v.mount(play);
  if (memory.home.length || long) v.el.append(out());
  let flock = 1000;
  last = [];
  const past: boolean[] = [];
  const first = !long && !memory.home.length;
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    v.route(qs.length, past);
    const r = await v.play({ ask: q.ask, names: q.names, values: q.values, answer: q.answer, hero: i === 0 && first ? "Split the flock." : undefined, seed: (long ? 100 : 3) + i * 7, next: i === qs.length - 1 ? "Who made it home?" : "Next" }, flock, i);
    if (run !== me) return v.unmount();
    flock = r.flock;
    past.push(r.right);
    last.push({ q, first: r.first });
    if (i === 0) tuck();
    memory.facts.push({ c: r.c, right: r.right, topic: q.topic, trap: q.trap });
    save();
  }
  v.unmount();
  (long ? memory.long : memory.home).push(flock);
  save();
  landed = { flock, forks: qs.length };
  go(long ? "you" : "home");
}

/** Two flocks flash past. Which was bigger? No knowledge needed, only eyes. */
async function eyes(): Promise<void> {
  close();
  const me = run;
  mode("play");
  const v = new ForkView(stage);
  v.mount(play);
  v.el.append(out());
  const rng = new Rng((Date.now() ^ (Math.random() * 1e9)) >>> 0);
  let flock = 1000;
  const past: boolean[] = [];
  const N = 8;
  const ratio = rng.shuffle([1.07, 1.1, 1.14, 1.18, 1.24, 1.3, 1.4, 1.6]);
  let sum = 0;
  let ok = 0;
  for (let i = 0; i < N; i++) {
    v.route(N, past);
    const few = 34 + rng.int(40);
    const many = Math.round(few * ratio[i]);
    const answer = (rng.bool() ? 1 : 0) as 0 | 1;
    const n: [number, number] = answer ? [few, many] : [many, few];
    const first = stage.turned ? "Top" : "Left";
    const second = stage.turned ? "Bottom" : "Right";
    const r = await v.play(
      {
        ask: "Which side had more birds?",
        names: [first, second],
        values: [`${n[0]} birds`, `${n[1]} birds`],
        answer,
        cloth: PAIRS[(i + 3) % PAIRS.length],
        seed: 60 + i * 5,
        next: i === N - 1 ? "How good are your eyes?" : "Next",
        before: async () => {
          v.el.classList.add("look");
          await wait(calm.matches ? 100 : 500);
          stage.shape(scatter(n, rng), { loose: 1.4, size: 1.15 });
          await wait(1500);
          stage.free();
          stage.count(drawn(flock, stage.w < 700));
          v.el.classList.remove("look");
        },
      },
      flock,
      i,
    );
    if (run !== me) return v.unmount();
    flock = r.flock;
    past.push(r.right);
    sum += r.c;
    ok += +r.right;
    memory.eyes.push({ c: r.c, right: r.right, topic: "eyes" });
    save();
  }
  v.unmount();
  memory.eyes = memory.eyes.slice(-200);
  save();
  verdict(flock, sum / N, ok / N, N);
}

/** Birds spread evenly over each side without touching, so only the number differs. */
function scatter(n: [number, number], rng: Rng): Float32Array {
  const pts: number[] = [];
  const z = stage.zone;
  const S = stage.turned ? stage.h : stage.w;
  [0, 1].forEach((k) => {
    const lo = k ? S / 2 + 46 : z.from + 8;
    const hi = k ? z.to - 8 : S / 2 - 46;
    const far = Math.sqrt(((hi - lo) * (z.b - z.a)) / 120) * 0.72;
    const mine: [number, number][] = [];
    for (let guard = 0; mine.length < n[k] && guard < 20000; guard++) {
      const u = rng.range(lo, hi);
      const w = rng.range(z.a, z.b);
      if (mine.every((q) => Math.hypot(q[0] - u, q[1] - w) > far * (guard > 9000 ? 0.5 : 1))) mine.push([u, w]);
    }
    for (const [u, w] of mine) pts.push(...(stage.turned ? [w, u] : [u, w]));
  });
  return Float32Array.from(pts);
}

function verdict(flock: number, said: number, right: number, n: number): void {
  const facts = memory.facts;
  const pairBar = (name: string, a: number, b: number): HTMLElement => h("div", { class: "duo" }, h("span", {}, name), h("i", { class: "say", style: `width:${a * 100}%` }, h("b", {}, `felt ${pc(a)}`)), h("i", { class: "was", style: `width:${b * 100}%` }, h("b", {}, `right ${pc(b)}`)));
  const f = facts.slice(-30);
  const el = h(
    "div",
    { class: "room" },
    h("header", {}, h("h1", { class: "ask" }, right > said + 0.04 ? "Your eyes know more than you think." : right < said - 0.04 ? "Your eyes were too sure." : "Your eyes know themselves."), h("p", { class: "sub" }, `${n} glances, ${birds(flock)} birds.`)),
    h("div", { class: "duos" }, pairBar("Your eyes", said, right), f.length >= 10 ? pairBar("Your facts", f.reduce((q, v) => q + v.c, 0) / f.length, f.filter((v) => v.right).length / f.length) : ""),
    h("a", { class: "go", href: "#rooms", "data-touch": true }, "All rooms"),
  );
  play.replaceChildren(el);
  stage.free();
  stage.solo("rose", 91);
  stage.split = 1;
  stage.zone = { from: 20, to: (stage.turned ? stage.h : stage.w) - 20, a: stage.turned ? 20 : stage.h * 0.62, b: stage.turned ? stage.w - 20 : stage.h - 90 };
  if (stage.turned) stage.zone.from = stage.h * 0.6;
}

// ---------- the ground: results, rooms, and what lies behind ----------

/** Writes words with birds. */
function spell(text: string, box: { x: number; y: number; w: number; h: number }, n: number): Float32Array {
  const c = document.createElement("canvas");
  c.width = 900;
  c.height = 300;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  let px = 260;
  const font = (): void => void (g.font = `800 ${px}px "Anek Latin", sans-serif`);
  font();
  px = Math.min(px, (px * 860) / g.measureText(text).width);
  font();
  g.textBaseline = "alphabetic";
  const m = g.measureText(text);
  g.fillText(text, 0, 270);
  const w = Math.ceil(m.width);
  const top = 270 - Math.ceil(m.actualBoundingBoxAscent);
  const tall = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
  const d = g.getImageData(0, top, Math.max(1, w), Math.max(1, tall)).data;
  const inside: number[] = [];
  let area = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 128) area++;
  // A hexagonal lattice clipped to the letters: even spacing reads far better than random dots.
  let step = Math.sqrt(area / n) * 1.07;
  for (let t = 0; t < 12; t++) {
    inside.length = 0;
    for (let y = step / 2, r = 0; y < tall; y += step * 0.866, r++) for (let x = (r % 2 ? step : step / 2); x < w; x += step) if (d[(Math.floor(y) * w + Math.floor(x)) * 4 + 3] > 128) inside.push(x, y);
    if (inside.length / 2 > n) step *= 1.02;
    else break;
  }
  const k = Math.min(box.w / w, box.h / tall);
  const ox = box.x + (box.w - w * k) / 2;
  const oy = box.y + (box.h - tall * k) / 2;
  return Float32Array.from(inside, (v, i) => (i % 2 ? oy + v * k : ox + v * k));
}

const ROOMS: { id: string; title: string; line: string; cloth: WayName; seed: number }[] = [
  { id: "eyes", title: "How many birds?", line: "Two flocks, one glance. No facts needed.", cloth: "rose", seed: 91 },
  { id: "split", title: "The best split", line: "There is exactly one. Find the top of the hill.", cloth: "sky", seed: 41 },
  { id: "rare", title: "One in a hundred", line: "The test says it is ill. Is it?", cloth: "leaf", seed: 23 },
  { id: "exam", title: "Guess or leave it blank?", line: "NEET, JEE, CAT and UPSC, settled with four bubbles.", cloth: "lilac", seed: 61 },
  { id: "rings", title: "The missing flights", line: "What the damaged launches could not show.", cloth: "milk", seed: 77 },
  { id: "plane", title: "The lost plane", line: "Search the sea. Every miss is a clue.", cloth: "teal", seed: 19 },
  { id: "long", title: "The long way home", line: "Twenty new forks. Then see your own curve.", cloth: "turmeric", seed: 14 },
];

function crowdStrip(flock: number): HTMLElement {
  // 100 real people, one mark each, on a scale where every step is ten times more birds.
  const lo = -1;
  const hi = 6;
  const at = (v: number): number => ((clamp(Math.log10(Math.max(v, 0.1)), lo, hi) - lo) / (hi - lo)) * 100;
  const bins = new Map<number, number>();
  const W = 700;
  const dots = crowd.map((v) => {
    const b = Math.round((at(v) / 100) * 46);
    const n = bins.get(b) ?? 0;
    bins.set(b, n + 1);
    return s("circle", { cx: ((b + 0.5) / 47) * W, cy: 118 - n * 13, r: 5.4 });
  });
  const x = (at(flock) / 100) * W;
  const better = crowd.filter((v) => v > flock).length;
  return h(
    "figure",
    { class: "crowd" },
    s("svg", { viewBox: `0 0 ${W} 160`, role: "img", "aria-label": `Out of 100 people, ${better} brought home more.` }, ...dots, ...[1, 1000, 1e6].map((v) => s("text", { x: (at(v) / 100) * W, y: 146, "text-anchor": v === 1 ? "start" : "middle" }, v === 1 ? "1 bird" : v === 1000 ? "1,000" : "a million")), s("path", { d: `M${x} 8V124`, class: "me" })),
    h("figcaption", {}, better === 0 ? "Nobody in a hundred did better." : better >= 99 ? "Almost everyone brought home more. One brave fork is all it takes." : `${better} in 100 people brought home more.`),
  );
}

/** The fork that hurt most, and what a humbler split would have done. */
function worstFork(): HTMLElement | null {
  if (last.length < 5) return null;
  const f = last.map(({ q, first }) => factor(q.answer ? 1 - first : first, true));
  const i = f.indexOf(Math.min(...f));
  if (f[i] > 0.98) return null;
  const { q, first } = last[i];
  const total = f.reduce((a, b) => a * b, 1000);
  const lean = q.answer === 0 ? 1 : 0; // the wrong road
  const gave = lean ? 1 - first : first;
  const big = h("b", {}, birds(total));
  const bar = h("div", { class: "bar" }, h("i", {}), h("i", {}));
  const ends = h("p", { class: "ends" }, h("b", {}, q.names[lean]), h("b", {}, q.names[1 - lean]));
  const input = h("input", { type: "range", min: 0.02, max: 0.999, step: 0.001, value: gave, "aria-label": `Share sent to ${q.names[lean]}` });
  const show = (): void => {
    const g = +input.value;
    bar.style.setProperty("--at", `${g * 100}%`);
    big.textContent = birds((total / f[i]) * factor(1 - g, true));
    input.setAttribute("aria-valuetext", `${pc(g)}, ${big.textContent} birds home`);
  };
  input.addEventListener("input", show);
  bar.append(input);
  show();
  return h("section", { class: "worst" }, h("h2", {}, "The fork that cost the most."), h("p", {}, `You sent ${gave > 0.994 ? "all but one bird" : pc(gave)} to ${q.names[lean]}. Drag it and see who comes home.`), ends, bar, h("p", { class: "big" }, big, " birds home"));
}

/** When you say this, it means that. */
function yourCurve(): HTMLElement | null {
  const a = memory.facts;
  if (a.length < 20) return null;
  const names = [...new Set(a.map((q) => q.topic))];
  const cv: Curve = fitCurve({ c: a.map((q) => q.c), right: a.map((q) => q.right), topic: a.map((q) => names.indexOf(q.topic)), topics: names.length }, undefined, { draws: 500 });
  const W = 520;
  const H = 440;
  const X = (c: number): number => 40 + ((c - 0.5) / 0.5) * (W - 60);
  const Y = (p: number): number => 20 + ((1 - p) / 0.6) * (H - 60);
  const g = cv.grid;
  const line = (f: (i: number) => number): string => g.map((c, i) => `${X(c).toFixed(1)},${Y(f(i)).toFixed(1)}`).join(" ");
  const svg = s(
    "svg",
    { viewBox: `0 0 ${W} ${H}`, class: "curve", role: "img", "aria-label": "How sure you said you were, against how often you were right" },
    ...[0.5, 0.75, 1].flatMap((v) => [s("line", { x1: X(0.5), x2: X(1), y1: Y(v), y2: Y(v), class: "level thin" }), s("text", { x: X(0.5) - 8, y: Y(v) + 5, "text-anchor": "end" }, pc(v)), s("text", { x: X(v), y: H - 12, "text-anchor": "middle" }, pc(v))]),
    s("polygon", { points: `${line((i) => cv.curve[i].hi)} ${g.map((c, i) => `${X(c).toFixed(1)},${Y(cv.curve[i].lo).toFixed(1)}`).reverse().join(" ")}`, class: "haze" }),
    s("line", { x1: X(0.5), y1: Y(0.5), x2: X(1), y2: Y(1), class: "honest" }),
    s("text", { x: X(0.72), y: Y(0.72) - 12, transform: `rotate(${(-Math.atan2(Y(0.5) - Y(1), X(1) - X(0.5)) * 180) / Math.PI} ${X(0.72)} ${Y(0.72) - 12})`, "text-anchor": "middle" }, "perfectly honest"),
    s("polyline", { points: line((i) => cv.curve[i].mean), class: "line" }),
  );
  const stem = s("line", { class: "stem" });
  const dot = s("circle", { r: 9, class: "peak" });
  svg.append(stem, dot);
  const said = h("b", {});
  const means = h("b", {});
  const flockOf = h("div", { class: "hundred", "aria-hidden": "true" }, ...Array.from({ length: 100 }, () => h("i", {})));
  const input = h("input", { type: "range", min: 0.5, max: 0.99, step: 0.01, value: 0.9, "aria-label": "How sure you say you are" });
  const show = (): void => {
    const c = +input.value;
    const i = clamp(Math.round((c - g[0]) * 100), 0, g.length - 1);
    const p = cv.curve[i].mean;
    said.textContent = pc(c);
    means.textContent = pc(p);
    for (const [k, v] of Object.entries({ x1: X(c), x2: X(c), y1: Y(p), y2: Y(0.4) })) stem.setAttribute(k, String(v));
    dot.setAttribute("cx", String(X(c)));
    dot.setAttribute("cy", String(Y(p)));
    [...flockOf.children].forEach((b, k) => (b.className = k < Math.round(p * 100) ? "" : "off"));
    input.setAttribute("aria-valuetext", `You say ${pc(c)}, it means ${pc(p)}`);
  };
  input.addEventListener("input", show);
  show();
  const hf = honestFlight(a.map((q) => q.c), a.map((q) => q.right));
  const mine = a.reduce((f, q) => f * factor(q.c, q.right), 1000);
  const honest = hf.flock[a.length];
  const over = cv.over.mean;
  const title = cv.pOver > 0.85 ? "You are surer than you should be." : cv.pOver < 0.15 ? "You know more than you admit." : "You know what you know.";
  return h(
    "section",
    { class: "yours", id: "curve" },
    h("h2", {}, title),
    h("div", { class: "pairup" }, h("div", {}, svg, input), h("div", {}, h("p", { class: "means" }, "When you say ", said, h("br"), "it means ", means), flockOf)),
    h("p", { class: "small" }, `${a.length} forks so far. ${over > 0 ? "Too sure" : "Too unsure"} by ${Math.abs(over * 100).toFixed(0)} points, give or take ${(((cv.over.hi - cv.over.lo) / 2) * 100).toFixed(0)}. All of them flown as one flock: ${birds(mine)} birds home. ${honest > mine ? `The same answers with honest splits: ${birds(honest)}.` : "You beat your own curve, so part of that was luck."}`),
  );
}

function hub(where: string): void {
  close();
  mode("hub");
  const top = h("section", { class: "top" });
  const parts: (HTMLElement | null)[] = [top];
  const L = landed;
  if (L) {
    const n = birds(L.flock);
    top.append(h("h1", {}, L.flock >= 1000 ? "came home." : L.flock < 50 ? "came home. Out of 1,000." : "came home, out of 1,000."), L.forks === 10 ? crowdStrip(L.flock) : "", h("a", { class: "down", href: "#rooms", "data-touch": true, "data-solid": true }, "Now get better"));
    stage.solo("turmeric", 14, 0.8);
    stage.split = 1;
    const put = (): void => {
      const low = top.querySelector("h1")!.getBoundingClientRect().top + document.documentElement.scrollTop - 22;
      const high = stage.turned ? stage.hem + 26 : 36;
      const side = stage.turned ? 22 : stage.hem + 40;
      const tall = Math.min(Math.max(low - high, 60), stage.h * 0.44, (stage.w - 2 * side) * 0.62);
      const flat = !stage.turned && stage.h < 520;
      const box = flat ? { x: stage.hem + 14, y: stage.h * 0.2, w: stage.w * 0.47 - stage.hem - 14, h: stage.h * 0.46 } : { x: side, y: low - tall, w: stage.w - 2 * side, h: tall };
      const m = stage.w < 700 ? 900 : 1500;
      const pts = spell(n, box, m);
      stage.shape(pts, { loose: 0.8, size: clamp(Math.sqrt((box.w * box.h) / m) / 19, 0.5, 1) });
    };
    onsize = put;
    top.prepend(h("p", { class: "vh" }, `${n} birds`));
  } else {
    top.classList.add("short");
    top.append(h("h1", {}, "Pick a road."), h("a", { class: "down", href: "#fly", "data-touch": true }, "Fly the first ten"));
    stage.solo("turmeric", 14, 0.8);
    stage.split = 1;
    stage.count(1000);
    onsize = () => (stage.zone = { from: 20, to: (stage.turned ? stage.h : stage.w) - 20, a: stage.turned ? 20 : stage.h * 0.15, b: stage.turned ? stage.w - 20 : stage.h * 0.55 });
  }
  const mine = yourCurve();
  parts.push(mine, where === "you" ? null : worstFork());
  parts.push(
    h(
      "nav",
      { class: "rooms", id: "rooms", "aria-label": "Rooms" },
      ...ROOMS.map((r) => h("a", { class: "band", href: `#${r.id}`, "data-cloth": r.cloth, "data-seed": r.seed }, h("canvas", { "aria-hidden": "true" }), h("span", {}, h("strong", {}, r.title), h("em", {}, r.line)), memory.seen.includes(r.id) ? h("u", { "aria-label": "visited" }, "✓") : "")),
    ),
    h(
      "section",
      { class: "deep" },
      fold("How it works", [
        "Every fork is a bet at fair odds. A flock split p to the right road grows by 2p. Over many forks, the split that grows fastest is your true chance of being right, so the game pays you for honesty and nothing else.",
        "Your curve is a Bayesian logistic model with a smooth bend and a little room for each topic. It starts from 181 real people and moves towards you as you answer. All of it runs in this page. Nothing you do is sent anywhere.",
        "The flock is up to 4,000 birds, each on its own spring. The cloth is woven in a shader, thread by thread. The more even your split, the further the threads fray.",
      ]),
      fold("Does it work?", [
        "Tested on people the engine had never met: it learned from 20 of their answers and predicted the next 20. It beat their own stated confidence clearly (log loss 0.531 against 0.583). Most of that comes from knowing how people in general behave. What it learned about each person added only a little from 20 answers.",
        "When those 181 people said they were 100% sure, they were wrong 8% of the time.",
        "Ten forks is mostly luck. In the study, honest splits brought home more birds than the person's own in about half of ten-fork flights, and in 69% of forty-fork flights.",
      ]),
      fold("Where the facts come from", [
        "1,145 countries, rivers, people, films and more, from Wikidata, the World Bank and Natural Earth. Two things are never compared when their values are too close to call or the sources disagree. State populations are from the 2011 census or later estimates.",
        h("p", {}, "The people: ", link("Mazancieux et al. 2020", "https://pmc.ncbi.nlm.nih.gov/articles/PMC7397761/"), ", from the open Confidence Database. The shuttle: ", link("Dalal, Fowlkes and Hoadley's data", "https://math.montana.edu/shancock/data/Challenger_Data.html"), " and the ", link("Rogers Commission", "https://www.nasa.gov/history/rogersrep/v1ch6.htm"), ". The plane: ", link("Stone et al. 2014", "https://arxiv.org/abs/1405.4720"), ". The birds are ", link("rosy starlings", "https://en.wikipedia.org/wiki/Rosy_starling"), ", which winter in India and breed in Central Asia. The cloth is ikat, from the country they fly to."),
      ]),
      memory.facts.length ? h("button", { class: "plain", type: "button", onclick: () => (forget(), (landed = null), (last = []), location.assign("#fly")) }, "Forget my answers and start again") : "",
    ),
    h("now-you-know" as "div", {}, h("p", {}, "The best split is your honest chance. Not a bird more."), h("p", {}, "People who were 100% sure were wrong 1 time in 12."), h("p", {}, "Tell a friend: Kabul is closer to Delhi than Kolkata is.")),
  );
  ground.replaceChildren(...(parts.filter(Boolean) as HTMLElement[]));
  // Only now: the birds are placed above a heading that has to be on the page to be measured.
  onsize?.();
  requestAnimationFrame(weave);
  if (where === "rooms") requestAnimationFrame(() => document.getElementById("rooms")?.scrollIntoView());
  if (where === "you") requestAnimationFrame(() => setTimeout(() => document.documentElement.scrollTop < 20 && document.getElementById("curve")?.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" }), 2600));
}
const link = (t: string, href: string): HTMLElement => h("a", { href }, t);
const fold = (t: string, ps: (string | HTMLElement)[]): HTMLElement => h("details", {}, h("summary", {}, t), ...ps.map((p) => (typeof p === "string" ? h("p", {}, p) : p)));

let onsize: (() => void) | null = null;
function weave(): void {
  for (const b of ground.querySelectorAll<HTMLElement>(".band")) {
    const c = b.querySelector("canvas")!;
    const r = b.getBoundingClientRect();
    const tall = r.width < 700;
    weaveInto(c, b.dataset.cloth as WayName, +b.dataset.seed!, tall, tall ? r.height * 0.5 : r.width * 0.46);
  }
}

// ---------- roads between the rooms ----------

function go(where: string): void {
  if (location.hash === `#${where}`) route();
  else location.hash = where;
}
function route(): void {
  const at = location.hash.slice(1);
  const rng = new Rng((Date.now() ^ (Math.random() * 1e9)) >>> 0);
  onsize = null;
  if (at && !memory.seen.includes(at)) {
    memory.seen.push(at);
    save();
  }
  const open = { split: splitRoom, rare: rareRoom, rings: ringsRoom, plane: planeRoom, exam: examRoom }[at];
  if (open) {
    close();
    mode("play");
    room = open(stage, play, () => go("rooms"));
    play.append(out());
    return;
  }
  if (at === "eyes") return void eyes();
  if (at === "long") return void fly(flight(bank, 20, rng), true);
  if (at === "home" || at === "rooms" || at === "you") return hub(at);
  void fly(memory.home.length ? flight(bank, 10, rng) : FIRST(), false);
}

async function start(): Promise<void> {
  try {
    stage = new Stage(document.getElementById("sky") as HTMLCanvasElement);
  } catch {
    play.append(h("p", { class: "sorry" }, "Your browser cannot draw the birds. Try a recent Chrome, Safari, Firefox or Edge."));
    return;
  }
  stage.size = stage.w < 700 ? 9 : 11;
  window.flock = { stage, memory, whole };
  await Promise.race([document.fonts.load('800 40px "Anek Latin"'), wait(1500)]);
  let timer = 0;
  addEventListener("resize", () => {
    stage.resize();
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      room?.onsize.forEach((f) => f());
      onsize?.();
      if (document.body.dataset.mode === "hub") weave();
    }, 120);
  });
  addEventListener("hashchange", route);
  // No need to fly birds nobody can see.
  const rest = (): void => {
    const hid = document.hidden || (document.body.dataset.mode === "hub" && document.documentElement.scrollTop > stage.h * 1.05);
    if (hid) stage.stop();
    else stage.start();
  };
  document.addEventListener("visibilitychange", rest);
  addEventListener("scroll", rest, { passive: true });
  addEventListener("hashchange", rest);
  addEventListener("load", tuck);
  if (!["", "#fly"].includes(location.hash)) landed = null;
  route();
  stage.start();
  tuck();
}
void start();
