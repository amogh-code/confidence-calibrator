import { bestPatrol, chance, lookedAndMissed, patrol, sea, type Sea } from "../../engine/search.ts";
import { Rng } from "../../engine/num.ts";
import { openRoom, space, type Room } from "../room.ts";
import type { Stage } from "../stage.ts";
import { h, pc, s } from "../ui.ts";

const SEE = 0.8;

/** The lost plane. A thousand birds stand for a thousand possible places. Every miss moves them. */
export function planeRoom(stage: Stage, root: HTMLElement, leave: () => void): Room {
  const r = openRoom(stage, root, "teal", 19, leave);
  const svg = s("svg", { class: "over", "aria-hidden": "true" });
  const read = h("p", { class: "big" });
  r.el.append(svg, read);
  const long = 22;
  const short = 13;
  const W = stage.turned ? short : long;
  const H = stage.turned ? long : short;
  const R = 1.6;
  let map: Sea;
  let wreck = 0;
  let looks: { x: number; y: number; hit?: boolean }[] = [];
  let found = false;
  let hover: { x: number; y: number } | null = null;
  let box = { x: 0, y: 0, c: 20 };
  let seed = 7;

  const lay = (): void => {
    const sp = space(r, 8);
    const c = Math.min(sp.w / W, (sp.h - read.offsetHeight - 14) / H);
    box = { x: sp.x + (sp.w - c * W) / 2, y: sp.y + read.offsetHeight + 12, c };
  };
  /** Hand out the 1,000 birds in proportion to the chances, largest remainders first. */
  const settle = (): void => {
    const want = [...map.p].map((p) => p * 1000);
    const n = want.map(Math.floor);
    let left = 1000 - n.reduce((a, b) => a + b, 0);
    for (const i of want.map((v, i) => [v - n[i], i]).sort((a, b) => b[0] - a[0]).map((q) => q[1])) {
      if (left-- <= 0) break;
      n[i]++;
    }
    const pts = new Float32Array(2000);
    let k = 0;
    // Walk the map in a snake so birds move to nearby squares rather than across the whole sea.
    for (let y = 0; y < H; y++)
      for (let q = 0; q < W; q++) {
        const x = y % 2 ? W - 1 - q : q;
        for (let j = 0; j < n[y * W + x]; j++, k++) {
          const a = j * 2.39996 + ((x * 7.13 + y * 3.71) % 6.28);
          const d = 0.5 * Math.sqrt((j + 0.5) / Math.max(4, n[y * W + x]));
          pts[2 * k] = box.x + (x + 0.5 + d * Math.cos(a)) * box.c;
          pts[2 * k + 1] = box.y + (y + 0.5 + d * Math.sin(a)) * box.c;
        }
      }
    stage.shape(pts, { loose: 0.7, size: Math.max(0.5, Math.min(0.8, box.c / 60)) });
  };
  const draw = (): void => {
    const kids: SVGElement[] = [s("rect", { x: box.x, y: box.y, width: box.c * W, height: box.c * H, class: "sea" })];
    const ring = (x: number, y: number, cls: string): SVGElement => s("circle", { cx: box.x + (x + 0.5) * box.c, cy: box.y + (y + 0.5) * box.c, r: (R + 0.45) * box.c, class: cls });
    looks.forEach((l, i) => kids.push(ring(l.x, l.y, `spent${i === looks.length - 1 ? " last" : ""}`)));
    if (hover && !found) kids.push(ring(hover.x, hover.y, "aim"));
    if (found) {
      const x = box.x + ((wreck % W) + 0.5) * box.c;
      const y = box.y + (Math.floor(wreck / W) + 0.5) * box.c;
      const u = Math.max(13, box.c * 0.55);
      kids.push(s("path", { class: "plane", d: "M0-1C.12-1 .17-.8 .17-.62V-.25L1 .28V.5L.17 .25V.68L.42 .88V1L0 .88-.42 1V.88L-.17 .68V.25L-1 .5V.28L-.17-.25V-.62C-.17-.8-.12-1 0-1Z", transform: `translate(${x} ${y}) rotate(38) scale(${u})` }));
    }
    svg.replaceChildren(...kids);
  };
  const say = (): void => {
    const b = bestPatrol(map, R, SEE);
    const p = hover && !found ? chance(map, patrol(map, hover.x, hover.y, R), SEE) : null;
    if (found) return;
    read.replaceChildren(...(p !== null ? ["Look here: ", h("b", {}, pc(p)), " chance."] : [looks.length ? "The best place left: " : "The best place to start: ", h("b", {}, pc(b.p)), " chance."]));
  };
  const look = (x: number, y: number): void => {
    if (found || x < 0 || y < 0 || x >= W || y >= H) return;
    const cells = patrol(map, x, y, R);
    const rng = new Rng(seed * 1000 + looks.length * 17 + x * 31 + y);
    looks.push({ x, y });
    hover = null;
    if (cells.includes(wreck) && rng.bool(SEE)) {
      found = true;
      r.tell(looks.length === 1 ? "Found it, first try." : `Found it in ${looks.length} searches.`, "Air France 447 was missing for two years. Mathematicians turned the failed searches into a map like this one, and it was found about a week into the next search.");
      read.replaceChildren();
      const pts = new Float32Array(2000);
      for (let i = 0; i < 1000; i++) {
        const a = i * 2.39996;
        const d = box.c * (1.3 + 3.2 * Math.sqrt(i / 1000));
        pts[2 * i] = box.x + ((wreck % W) + 0.5) * box.c + d * Math.cos(a);
        pts[2 * i + 1] = box.y + (Math.floor(wreck / W) + 0.5) * box.c + d * Math.sin(a);
      }
      stage.shape(pts, { loose: 3, size: 0.6 });
      draw();
      void r.press("Lose another").then(() => r.alive && begin());
      return;
    }
    map = lookedAndMissed(map, cells, SEE);
    if (looks.length === 1) r.tell("Nothing. So the birds move.", "You might have missed it, so a few stay. The rest leave for everywhere else.");
    else if (looks.length === 3) r.tell("Every miss is a clue.", "Keep looking where the birds are thickest.");
    say();
    settle();
    draw();
  };
  const begin = (): void => {
    seed++;
    const rng = new Rng(seed);
    const at = (): { x: number; y: number } => ({ x: 2 + rng.int(W - 4), y: 2 + rng.int(H - 4) });
    const a = at();
    let b = at();
    for (let i = 0; i < 40 && Math.hypot(a.x - b.x, a.y - b.y) < 8; i++) b = at();
    map = sea(W, H, [
      { ...a, sd: 1.7, weight: 0.45 },
      { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, sd: 3, weight: 0.3 },
      { ...b, sd: 1.5, weight: 0.25 },
    ]);
    wreck = rng.weighted(map.p);
    looks = [];
    found = false;
    r.tell("Find the lost plane.", "Each bird is one place it could be. Touch the sea to search there. You will miss it 1 time in 5, even when it is there.");
    say();
    requestAnimationFrame(() => {
      lay();
      settle();
      draw();
    });
  };
  const cell = (e: PointerEvent): { x: number; y: number } => ({ x: Math.floor((e.clientX - box.x) / box.c), y: Math.floor((e.clientY - box.y) / box.c) });
  r.el.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    const c = cell(e);
    hover = c.x >= 0 && c.y >= 0 && c.x < W && c.y < H ? c : null;
    say();
    draw();
  });
  r.el.addEventListener("click", (e) => {
    if ((e.target as Element).closest("button,details,a")) return;
    const c = cell(e as PointerEvent);
    look(c.x, c.y);
  });
  r.el.tabIndex = 0;
  r.el.addEventListener("keydown", (e) => {
    if (e.target !== r.el || found) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) {
      e.preventDefault();
      const q = hover ?? bestPatrol(map, R, SEE);
      hover = { x: Math.max(0, Math.min(W - 1, q.x + d[0])), y: Math.max(0, Math.min(H - 1, q.y + d[1])) };
      say();
      draw();
    } else if (e.key === "Enter" && hover) look(hover.x, hover.y);
  });
  r.onsize.push(() => {
    lay();
    if (!found) settle();
    draw();
  });
  begin();
  return r;
}
