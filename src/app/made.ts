import { fair, type Item, type Table } from "../bank/questions.ts";
import { factor, growth } from "../engine/flock.ts";
import data from "./made.json" with { type: "json" };
import { site } from "./site.ts";
import { calm, Spring, Stage } from "./stage.ts";
import { birds, h, pc, s, slider, wait, whole } from "./ui.ts";

/** Charts are drawn at the size they are shown, so their words stay readable on a phone. */
const small = innerWidth < 821;
const $ = (id: string): HTMLElement => document.getElementById(id)!;
const path = (x: (v: number) => number, y: (v: number) => number, xs: number[], ys: number[]): string => xs.map((v, i) => `${x(v).toFixed(1)},${y(ys[i]).toFixed(1)}`).join(" ");

/** The game in four layers. All four follow the same number: how sure you are. */
function peel(): void {
  const box = $("peel");
  const stack = $("stack");
  const layers = [0, 1, 2, 3].map((i) => $(`l${i}`));
  const names = [...$("names").querySelectorAll("button")];
  let sure = 0.3;
  let cloth: Stage | null = null;
  let flock: Stage | null = null;
  try {
    cloth = new Stage($("weave") as HTMLCanvasElement, false, "cloth");
    flock = new Stage($("birds") as HTMLCanvasElement, false, "birds");
  } catch {
    box.classList.add("still");
  }

  // The bottom layer: what a fork does to the flock, for every split. x2 at one end, nothing at the other.
  const W = 640;
  const H = 400;
  const X = (p: number): number => 40 + p * (W - 80);
  const Y = (f: number): number => H - 50 - (f / 2) * (H - 120);
  const up = s("circle", { r: 14, fill: "#f3b91b" });
  const dn = s("circle", { r: 14, fill: "#35aca3" });
  const tu = s("text", { "text-anchor": "middle" });
  const td = s("text", { "text-anchor": "middle" });
  layers[3].append(
    s("svg", { viewBox: `0 0 ${W} ${H}` }, ...[0, 1, 2].map((f) => s("line", { x1: 40, x2: W - 40, y1: Y(f), y2: Y(f), stroke: "#f6f3ea", "stroke-opacity": 0.3, "stroke-width": 2 })), s("path", { d: `M${X(0)} ${Y(0)}L${X(1)} ${Y(2)}`, stroke: "#f3b91b", "stroke-width": 8 }), s("path", { d: `M${X(0)} ${Y(2)}L${X(1)} ${Y(0)}`, stroke: "#35aca3", "stroke-width": 8 }), up, dn, tu, td),
  );
  const words = [$("wa"), $("wb")];
  const knob = layers[0].querySelector<HTMLElement>(".knob")!;
  let laid = "";
  const place = (at: number): void => {
    const w = stack.offsetWidth;
    const H2 = stack.offsetHeight;
    const key = `${at.toFixed(4)} ${w}`;
    if (key === laid) return;
    laid = key;
    words.forEach((el, i) => {
      const q = i ? 1 - at : at;
      const k = Math.max(0, Math.min(1, (q - 0.1) / 0.8));
      el.style.fontSize = `${(w * (0.035 + 0.055 * k)).toFixed(1)}px`;
      el.style.fontVariationSettings = `"wdth" ${(78 + 47 * k).toFixed(0)},"wght" ${(420 + 380 * k).toFixed(0)}`;
      const m = el.offsetWidth / 2;
      const x = Math.max(m + 14, Math.min(w - m - 14, (i ? (at + 1) / 2 : at / 2) * w));
      el.style.transform = `translate(${x.toFixed(1)}px,${(H2 * 0.83).toFixed(1)}px) translate(-50%,-50%)`;
    });
    knob.style.transform = `translate(${(at * w).toFixed(1)}px,0)`;
    for (const [dot, text, f] of [[up, tu, factor(at, true)], [dn, td, factor(1 - at, true)]] as const) {
      dot.setAttribute("cx", String(X(at)));
      dot.setAttribute("cy", String(Y(f)));
      text.setAttribute("x", String(Math.max(90, Math.min(W - 90, X(at)))));
      text.setAttribute("y", String(Y(f) - 26));
      text.textContent = `×${f.toFixed(2)}`;
    }
  };
  const lean = (p: number): void => {
    sure = p;
    for (const st of [cloth, flock]) {
      if (!st) continue;
      st.seam.to = p;
      st.split = p;
      st.fray.to = 4 * p * (1 - p);
    }
    if (!cloth) place(p);
  };
  const open = new Spring(0, 60, 11);
  const apart = slider("Pull it apart", 0, 1, 0.01, 0, (v) => (v < 0.02 ? "whole" : pc(v)), (v) => {
    open.to = v;
    if (!cloth || calm.matches) stack.style.setProperty("--k", v.toFixed(3));
  });
  const pull = apart.querySelector("input")!;
  $("levers").append(apart, slider("Lean", 0.03, 0.97, 0.01, sure, (v) => (v < 0.5 ? `${pc(1 - v)} Argentina` : `${pc(v)} India`), lean));

  let up2 = -1;
  names.forEach((b, i) => {
    b.setAttribute("aria-pressed", "false");
    const lift = (on: boolean): void => {
      up2 = on ? i : -1;
      stack.classList.toggle("lift", on);
      layers.forEach((l, j) => l.classList.toggle("up", on && j === i));
      names.forEach((q, j) => q.setAttribute("aria-pressed", String(on && j === i)));
      // One layer can only be seen on its own once they are apart.
      if (on && +pull.value < 0.5) {
        pull.value = "1";
        pull.dispatchEvent(new Event("input"));
      }
    };
    b.addEventListener("click", () => lift(up2 !== i));
  });

  if (!cloth || !flock) {
    layers[2].style.background = "linear-gradient(90deg,var(--turmeric) 30%,var(--teal) 0)";
    lean(sure);
    return;
  }
  const a = cloth;
  const b = flock;
  const clock = $("clock");
  const ms = clock.querySelector("b")!;
  void Promise.race([document.fonts.load('800 40px "Anek Latin"'), wait(1200)]).then(() => {
    const size = (): void => {
      for (const st of [a, b]) {
        st.resize();
        st.turned = false;
      }
      b.size = Math.max(5, b.w * 0.0135);
      b.zone = { from: b.w * 0.07, to: b.w * 0.93, a: b.h * 0.1, b: b.h * 0.7 };
      laid = "";
    };
    size();
    a.weave(0, "turmeric", 3);
    a.weave(1, "teal", 8);
    b.count(1000);
    lean(sure);
    a.seam.set(sure);
    b.seam.set(sure);
    let t = 0;
    a.tick = (dt) => {
      place(Math.max(0.02, Math.min(0.98, a.seam.x)));
      stack.style.setProperty("--k", open.step(dt).toFixed(4));
      if ((t += dt) > 0.7) {
        t = 0;
        clock.hidden = false;
        ms.textContent = (a.cost + b.cost).toFixed(1);
      }
    };
    let seen = false;
    let shown = false;
    const rest = (): void => {
      for (const st of [a, b]) seen && !document.hidden ? st.start() : st.stop();
    };
    new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      rest();
      // It comes apart by itself once, so nobody has to guess what the slider does.
      if (seen && !shown) {
        shown = true;
        void wait(1100).then(() => {
          if (+pull.value > 0) return;
          pull.value = "1";
          pull.dispatchEvent(new Event("input"));
        });
      }
    }).observe(stack);
    document.addEventListener("visibilitychange", rest);
    let timer = 0;
    let w = innerWidth;
    addEventListener("resize", () => {
      if (innerWidth === w) return;
      w = innerWidth;
      clearTimeout(timer);
      timer = window.setTimeout(size, 120);
    });
  });
}

/** Forty-two rivers. Touch one, and the ones too close to compare turn red. */
function rivers(): void {
  const t = data.rivers as unknown as Table;
  const items = [...t.items].sort((a, b) => b[1] - a[1]);
  const far = (i: Item): number => i[3] ?? i[1];
  const gap = small ? 8 : 11;
  const W = small ? 350 : 720;
  const H = items.length * gap + 8;
  const X = (km: number): number => (km / 6700) * W;
  const lines = items.map((r, i) => s("line", { x1: 0, x2: X(far(r)), y1: 6 + i * gap, y2: 6 + i * gap }));
  const name = s("text", { style: "font-weight:800;font-size:22px" });
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "The lengths of 42 rivers, longest first" }, ...lines, name);
  const show = (i: number): void => {
    const near = items.filter((r, j) => j !== i && !fair(t, items[i], r));
    lines.forEach((l, j) => l.setAttribute("class", j === i ? "mine" : near.includes(items[j]) ? "close" : ""));
    const x = X(far(items[i])) + 12;
    const end = x > W * 0.72;
    name.setAttribute("x", String(end ? W : x));
    name.setAttribute("text-anchor", end ? "end" : "start");
    name.setAttribute("y", String(end ? 6 + i * gap + (i > 3 ? -12 : 26) : 13 + i * gap));
    name.textContent = `${items[i][0]}, ${whole(items[i][1])} km`;
    const list = near.map((r) => r[0].replace(/ River$/, ""));
    $("refuse").replaceChildren(`Is the ${items[i][0]} longer than the `, h("b", {}, list.length ? list.join(", ").replace(/, ([^,]*)$/, " or $1") : "others"), list.length ? "? Too close to be sure, so it never asks." : "? Clear every time.");
  };
  const pick = slider("Pick a river", 0, items.length - 1, 1, 13, (i) => items[i][0].replace(/ River$/, ""), show);
  const input = pick.querySelector("input")!;
  const to = (e: PointerEvent): void => {
    const b = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(items.length - 1, Math.round((((e.clientY - b.top) / b.height) * H - 6) / gap)));
    if (+input.value === i) return;
    input.value = String(i);
    input.dispatchEvent(new Event("input"));
  };
  svg.addEventListener("pointermove", (e) => (e as PointerEvent).pointerType === "mouse" && to(e as PointerEvent));
  svg.addEventListener("pointerdown", (e) => to(e as PointerEvent));
  $("rivers").append(svg, pick);
  show(13);
  const p = data.pairs;
  $("tally").append(...([[p.things, "things in 24 tables"], [p.fair, "fair questions"], [p.all - p.fair, "too close to ask"]] as const).map(([n, l]) => h("li", {}, h("b", {}, whole(n)), l)));
}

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
  $("pays").append(svg, slider("What you say, every time", 0.5, 0.99, 0.01, 0.95, pc, show), h("figcaption", {}, "Birds home after 20 forks, if exactly 16 go your way. The top of the hill is honesty: 80%."));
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
    s("text", { x: X(0.985), y: Y(0.525), "text-anchor": "end", fill: "var(--crimson)", style: "fill:var(--crimson)" }, "the truth about them"),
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

peel();
rule();
pays();
learn();
checked();
rivers();
site();
