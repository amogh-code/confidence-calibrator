import { growth } from "../engine/flock.ts";
import data from "./how.json" with { type: "json" };
import { bands } from "./loom.ts";
import { birds, h, pc, s, slider } from "./ui.ts";

/** Charts are drawn at the size they are shown, so their words stay readable on a phone. */
const small = innerWidth < 821;
const $ = (id: string): HTMLElement => document.getElementById(id)!;
const path = (x: (v: number) => number, y: (v: number) => number, xs: number[], ys: number[]): string => xs.map((v, i) => `${x(v).toFixed(1)},${y(ys[i]).toFixed(1)}`).join(" ");

/** One flock of threads that parts at the fork. The right road comes out twice as wide. */
function rule(): void {
  const N = 40;
  const W = small ? 350 : 640;
  const H = small ? 330 : 440;
  const threads = Array.from({ length: N * 2 }, () => s("path", { class: "thread" }));
  const right = s("text", { x: W, y: small ? 34 : 60, "text-anchor": "end", class: "big" });
  const wrong = s("text", { x: W, y: H - 26, "text-anchor": "end", class: "big" });
  const svg = s(
    "svg",
    { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "A thousand birds split between two roads" },
    ...threads,
    s("text", { x: 0, y: H / 2 - (small ? 54 : 78), class: "big" }, "1,000"),
    right,
    s("text", { x: W, y: small ? 54 : 84, "text-anchor": "end" }, "if you were right"),
    wrong,
    s("text", { x: W, y: H - 6, "text-anchor": "end" }, "if you were wrong"),
  );
  const show = (p: number): void => {
    const top = Math.round(N * p);
    const g = small ? 2.3 : 3.1;
    // Each thread that enters leaves as two: that is the doubling.
    threads.forEach((t, i) => {
      const from = Math.floor(i / 2);
      const up = from < top;
      const y0 = H / 2 + (from - N / 2) * g;
      const n = up ? top * 2 : (N - top) * 2;
      const k = up ? i : i - top * 2;
      const mid = up ? (small ? 132 : 172) : H - (small ? 78 : 96);
      const y1 = mid + (k - n / 2) * (g * 0.62);
      t.setAttribute("d", `M0 ${y0}H${W * 0.3}C${W * 0.52} ${y0} ${W * 0.52} ${y1} ${W * 0.74} ${y1}H${W}`);
      t.setAttribute("stroke", up ? (i % 4 < 2 ? "var(--indigo)" : "var(--ink)") : i % 4 < 2 ? "var(--crimson)" : "var(--ink)");
    });
    right.textContent = birds(2000 * p);
    wrong.textContent = birds(2000 * (1 - p));
  };
  show(0.8);
  $("rule").append(svg, slider("How sure you say you are", 0.5, 0.99, 0.01, 0.8, pc, show));
}

/** Twenty forks for someone who is right 8 times in 10, by what they say. The top is at 80%. */
function pays(): void {
  const W = small ? 350 : 600;
  const H = small ? 300 : 380;
  const T = 0.8;
  const home = (p: number): number => 1000 * 2 ** (20 * growth(p, T));
  const X = (p: number): number => 14 + ((p - 0.5) / 0.49) * (W - 28);
  const Y = (v: number): number => 60 + ((4.7 - Math.log10(Math.max(1, v))) / 4.7) * (H - 74);
  const xs = Array.from({ length: 99 }, (_, i) => 0.5 + i * 0.005);
  const knob = s("circle", { r: 13, class: "knob" });
  const said = s("text", { class: "big", x: 0, y: 36 });
  const svg = s(
    "svg",
    { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Birds home after twenty forks, by how sure you say you are. Highest at 80 percent." },
    s("line", { x1: 0, x2: W, y1: Y(1000), y2: Y(1000), class: "guide" }),
    s("text", { x: 0, y: Y(1000) + 24 }, "1,000 you began with"),
    s("polyline", { points: path(X, Y, xs, xs.map(home)), class: "curveline" }),
    knob,
    said,
  );
  const show = (p: number): void => {
    const v = home(p);
    knob.setAttribute("cx", String(X(p)));
    knob.setAttribute("cy", String(Y(v)));
    said.textContent = `${birds(v)} birds`;
  };
  show(0.95);
  $("pays").append(svg, slider("What you say, every time", 0.5, 0.99, 0.01, 0.95, pc, show), h("figcaption", {}, "Birds home after 20 forks, if exactly 16 go your way."));
}

/** The curve of a made-up person, as the answers come in. */
function learn(): void {
  const W = small ? 350 : 560;
  const H = small ? 340 : 460;
  const X = (c: number): number => 46 + ((c - 0.5) / 0.5) * (W - 66);
  const Y = (p: number): number => 16 + ((1 - p) / 0.55) * (H - 60);
  const g = data.grid;
  const haze = s("polygon", { class: "haze" });
  const line = s("polyline", { class: "curveline" });
  const svg = s(
    "svg",
    { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "The curve for a made-up person, narrowing as answers come in" },
    haze,
    ...[0.5, 0.75, 1].flatMap((v) => [s("text", { x: 34, y: Y(v) + 6, "text-anchor": "end" }, pc(v)), s("text", { x: X(v), y: H - 8, "text-anchor": v === 1 ? "end" : "middle" }, pc(v))]),
    s("line", { x1: X(0.5), y1: Y(0.5), x2: X(1), y2: Y(1), class: "guide" }),
    s("polyline", { points: path(X, Y, g, data.truth), class: "true" }),
    line,
    s("text", { x: X(0.8) - 12, y: Y(0.87), "text-anchor": "end" }, "perfectly honest"),
    s("text", { x: X(0.985), y: Y(0.6), "text-anchor": "end", fill: "var(--crimson)", style: "fill:var(--crimson)" }, "the truth about them"),
  );
  const show = (i: number): void => {
    const q = data.learn[i];
    line.setAttribute("points", path(X, Y, g, q.mean));
    haze.setAttribute("points", `${path(X, Y, g, q.hi)} ${path(X, Y, [...g].reverse(), [...q.lo].reverse())}`);
  };
  show(1);
  $("learn").append(svg, slider("Answers so far", 0, data.learn.length - 1, 1, 1, (i) => String(data.learn[i].n), show), h("figcaption", {}, "Across: how sure they say they are. Up: how often they are right."));
}

function checked(): void {
  const W = 340;
  const H = 260;
  const X = (i: number): number => 60 + i * 50;
  const Y = (p: number): number => 20 + ((1 - p) / 0.5) * (H - 60);
  const mids = [0.55, 0.65, 0.75, 0.85, 0.95, 1];
  const label = ["50s", "60s", "70s", "80s", "90s", "100%"];
  $("said").append(
    s(
      "svg",
      { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": data.said.map((q) => `Said ${q.k}%, right ${pc(q.right)}`).join(". ") },
      s("polyline", { points: mids.map((m, i) => `${X(i)},${Y(m)}`).join(" "), class: "guide", fill: "none" }),
      ...data.said.flatMap((q, i) => [
        s("line", { x1: X(i), x2: X(i), y1: Y(mids[i]), y2: Y(q.right), stroke: "var(--crimson)", "stroke-width": 5 }),
        s("circle", { cx: X(i), cy: Y(q.right), r: 9, class: "dot" }),
        s("text", { x: X(i), y: Y(q.right) + 32, "text-anchor": "middle" }, String(Math.round(q.right * 100))),
        s("text", { x: X(i), y: H - 2, "text-anchor": "middle" }, label[i]),
      ]),
    ),
    h("figcaption", {}, "How sure they said they were, and how often they were right. The red gap is overconfidence."),
  );
  const most = Math.max(...Object.values(data.twenty));
  const bar = (name: string, v: number, cls = ""): HTMLElement => h("div", { class: cls }, h("span", {}, name, h("b", {}, birds(Math.round(v / 1000) * 1000))), h("i", { style: `width:${(v / most) * 100}%` }));
  $("twenty").append(
    h("div", { class: "rows" }, bar("Their own confidence", data.twenty.own), bar("One curve for everybody", data.twenty.crowd), bar("A curve for each person", data.twenty.engine, "ours")),
    h("figcaption", {}, "Birds home after 20 forks, at each one’s average growth. A curve of your own adds only a little."),
  );
  const flock = (p: number, name: string): HTMLElement => h("div", {}, h("span", {}, name, h("b", {}, `${Math.round(p * 100)} in 100`)), h("div", { class: "birds", "aria-hidden": "true" }, ...Array.from({ length: 100 }, (_, i) => h("i", { class: i < Math.round(p * 100) ? "on" : "" }))));
  $("luck").append(
    h("div", { class: "rows" }, flock(data.honestBetter[0], "After 10 forks"), flock(data.honestBetter[1], "After 40 forks")),
    h("figcaption", {}, "Flights where honest splits beat the person’s own. Ten forks is mostly luck."),
  );
}

rule();
pays();
learn();
checked();
bands();
