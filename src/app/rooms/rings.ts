import { atTemp, fitRings, FLIGHTS, LAUNCH } from "../../engine/rings.ts";
import { clamp } from "../../engine/num.ts";
import { openRoom, space, type Room } from "../room.ts";
import { Spring, type Stage } from "../stage.ts";
import { h, pc, s } from "../ui.ts";

const C = (f: number): number => Math.round(((f - 32) * 5) / 9);
const deg = (f: number): string => String(C(f)).replace("-", "−");

/** The missing flights: 23 real shuttle launches before Challenger, and the 16 that the chart left out. */
export function ringsRoom(stage: Stage, root: HTMLElement, leave: () => void): Room {
  const r = openRoom(stage, root, "milk", 77, leave);
  stage.shown = false;
  r.onleave.push(() => (stage.shown = true));
  const svg = s("svg", { class: "over rings", "aria-hidden": "true" });
  r.el.append(svg);
  const harmed = FLIGHTS.filter((f) => f[1] > 0);
  const clean = FLIGHTS.filter((f) => f[1] === 0);
  let drop = -1;
  let temp = 75;
  let asked = false;
  const falls = clean.map(() => new Spring(-1, 90, 9));
  const all = fitRings(FLIGHTS);
  const curve = Array.from({ length: 56 }, (_, i) => ({ t: 28 + i, ...atTemp(all, 28 + i, 400) }));
  let box = { x: 0, y: 0, w: 1, h: 1 };
  const X = (t: number): number => box.x + ((t - 28) / 55) * box.w;
  const Y = (k: number): number => box.y + box.h - (k / 3.35) * box.h;
  const P = (p: number): number => box.y + box.h - p * (box.h * (3 / 3.35));

  const stacked = new Map<string, number>();
  const spot = (t: number, d: number): number => {
    const key = `${t}|${d}`;
    const n = stacked.get(key) ?? 0;
    stacked.set(key, n + 1);
    return n;
  };
  const draw = (): void => {
    const sp = space(r, 14);
    box = { x: sp.x + 34, y: sp.y + 6, w: sp.w - 50, h: sp.h - 50 };
    stacked.clear();
    const R = Math.max(6, Math.min(15, box.w / 60));
    const kids: SVGElement[] = [];
    for (const t of [30, 40, 50, 60, 70, 80]) kids.push(s("line", { x1: X(t), x2: X(t), y1: box.y, y2: box.y + box.h, class: "level thin" }), s("text", { x: X(t), y: box.y + box.h + 22, "text-anchor": "middle" }, stage.w < 500 ? `${deg(t)}°` : `${deg(t)}°C`));
    kids.push(s("line", { x1: box.x, x2: box.x + box.w, y1: Y(0), y2: Y(0), class: "axis" }));
    if (asked) {
      const up = curve.map((q) => `${X(q.t).toFixed(1)},${P(q.hi).toFixed(1)}`);
      const dn = curve.map((q) => `${X(q.t).toFixed(1)},${P(q.lo).toFixed(1)}`).reverse();
      kids.push(s("polygon", { points: [...up, ...dn].join(" "), class: "haze" }), s("polyline", { points: curve.map((q) => `${X(q.t).toFixed(1)},${P(q.any).toFixed(1)}`).join(" "), class: "line" }));
    } else for (const k of [1, 2, 3]) kids.push(s("text", { x: box.x - 12, y: Y(k) + 5, "text-anchor": "end" }, String(k)));
    if (!asked) kids.push(s("text", { x: box.x - 6, y: Y(3) - 22, class: "tag" }, "damaged seals"));
    else kids.push(s("text", { x: box.x - 6, y: P(1) - 12, class: "tag" }, "chance of damage"));
    for (const [t, d] of harmed) {
      const n = spot(t, d);
      kids.push(s("circle", { cx: X(t), cy: Y(d) - n * (R * 2.3), r: R, class: "ring bad" }));
    }
    if (drop >= 0)
      clean.forEach(([t], i) => {
        const n = spot(t, 0);
        const land = Y(0) - R - 3 - n * (R * 2.3);
        const k = falls[i].x;
        kids.push(s("circle", { cx: X(t), cy: k < 0 ? -40 : land * k + -40 * (1 - k), r: R, class: "ring" }));
      });
    if (asked) {
      const q = atTemp(all, temp, 400);
      kids.push(s("line", { x1: X(temp), x2: X(temp), y1: P(q.any), y2: box.y + box.h, class: "stem" }), s("circle", { cx: X(temp), cy: P(q.any), r: 9, class: "peak" }));
      grip.style.transform = `translate(${X(temp)}px,${box.y + box.h}px) translate(-50%,-50%)`;
      grip.setAttribute("aria-valuenow", String(C(temp)));
      grip.setAttribute("aria-valuetext", `${C(temp)} degrees, ${pc(q.any)} chance of damage`);
      if (temp <= LAUNCH + 0.6) r.tell(`−1°C. ${pc(Math.min(0.99, q.any))}.`, "The forecast for 28 January 1986, and the chance of damaged seals. Challenger was launched.");
      else r.tell(`${deg(temp)}°C. ${pc(q.any)}.`, "Pull it left, to the morning Challenger launched.");
    }
    svg.replaceChildren(...kids);
  };
  const grip = h("div", { class: "grip low", role: "slider", tabindex: "0", "aria-label": "Launch temperature", "aria-valuemin": "-1", "aria-valuemax": "27" }, h("i"));
  const pull = (x: number): void => {
    temp = clamp(28 + ((x - box.x) / box.w) * 55, LAUNCH, 82);
    draw();
  };
  void (async () => {
    r.tell("Is it the cold?", "Seven shuttle launches came back with damaged seals. Each ring is one launch.");
    requestAnimationFrame(draw);
    await r.press("Show the other 16");
    if (!r.alive) return;
    drop = 0;
    r.tell("Sixteen came back clean.", "Every one of them on a warm day, 19°C or more. Leave them off the chart and you cannot see the cold.");
    stage.tick = (dt) => {
      drop += dt;
      falls.forEach((f, i) => {
        if (drop > 0.3 + i * 0.09) {
          if (f.x < 0) f.x = 0;
          f.to = 1;
        }
        if (f.x >= 0) f.step(dt);
      });
      if (drop < 5) draw();
    };
    r.onleave.push(() => (stage.tick = null));
    await r.press("Draw the risk");
    if (!r.alive) return;
    asked = true;
    r.el.append(grip);
    grip.focus({ preventScroll: true });
    let held = false;
    r.el.addEventListener("pointerdown", (e) => {
      if ((e.target as Element).closest("button,details,a")) return;
      held = true;
      r.el.setPointerCapture(e.pointerId);
      pull(e.clientX);
    });
    r.el.addEventListener("pointermove", (e) => held && pull(e.clientX));
    for (const k of ["pointerup", "pointercancel"]) r.el.addEventListener(k, () => (held = false));
    grip.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -60, End: 60 }[e.key];
      if (d) {
        e.preventDefault();
        temp = clamp(temp + d, LAUNCH, 82);
        draw();
      }
    });
    r.foot.append(h("details", { class: "maths" }, h("summary", {}, "The record"), h("p", {}, "23 launches, from Dalal, Fowlkes and Hoadley (1989). The night before the launch, engineers argued against it. The inquiry found that comparing only the damaged flights shows nothing irregular, and that with every flight included the picture is “substantially different”."), h("p", {}, "The curve is a Bayesian logistic fit. No launch had been colder than 12°C, so the left end is a stretch beyond the data. The shaded part shows how much the fit itself is unsure of."), h("p", {}, h("a", { href: "https://www.nasa.gov/history/rogersrep/v1ch6.htm" }, "Rogers Commission, chapter 6"))));
    draw();
  })();
  r.onsize.push(draw);
  return r;
}
