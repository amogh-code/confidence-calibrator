import { flag } from "../../engine/rare.ts";
import { ForkView } from "../fork.ts";
import { openRoom, space, type Room } from "../room.ts";
import type { Stage } from "../stage.ts";
import { h, pc, slider, wait } from "../ui.ts";

const RATES = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.5];
const oneIn = (r: number): string => (r <= 0.2 ? `1 in ${Math.round(1 / r)}` : pc(r));

/** The rare thing. A good test, a rare illness, and why most alarms are false. */
export function rareRoom(stage: Stage, root: HTMLElement, leave: () => void): Room {
  const r = openRoom(stage, root, "leaf", 23, leave);
  let rate = 0.01;
  let good = 0.9;
  const read = h("p", { class: "big" });

  const arrange = (): void => {
    const f = flag(1000, rate, good, good);
    const flagged = f.found + f.falseAlarm;
    read.replaceChildren(h("b", {}, String(flagged)), " birds tested positive. ", h("b", { class: "red" }, String(f.found)), f.found === 1 ? " is really ill. " : " are really ill. ", h("b", {}, pc(f.chance)));
    const sp = space(r, 10);
    const y0 = sp.y + read.offsetHeight + 14;
    const H = sp.h - read.offsetHeight - 14;
    // Two blocks: everyone cleared, and everyone flagged. Areas match the counts, but the flagged birds stand further apart.
    const wideways = sp.w > H * 1.3;
    const gap = 34;
    const share = Math.max(0.3, Math.min(0.62, flagged / 1000 + 0.22));
    const A = wideways ? { x: sp.x, y: y0, w: (sp.w - gap) * (1 - share), h: H } : { x: sp.x, y: y0 + H * share + gap, w: sp.w, h: H * (1 - share) - gap };
    const B = wideways ? { x: sp.x + A.w + gap, y: y0, w: (sp.w - gap) * share, h: H } : { x: sp.x, y: y0, w: sp.w, h: H * share };
    const lay = (n: number, b: { x: number; y: number; w: number; h: number }, most: number): [number, number][] => {
      if (!n) return [];
      const step = Math.min(most, Math.sqrt((b.w * b.h) / n) * 0.98);
      const cols = Math.max(1, Math.floor(b.w / step));
      const rows = Math.ceil(n / cols);
      const st = Math.min(step, b.h / rows);
      return Array.from({ length: n }, (_, i) => [b.x + (b.w - cols * step) / 2 + ((i % cols) + 0.5) * step, b.y + (b.h - rows * st) / 2 + (Math.floor(i / cols) + 0.5) * st]);
    };
    const pos = lay(flagged, B, 44);
    const neg = lay(1000 - flagged, A, 30);
    const pts = new Float32Array(2000);
    // Ill birds come first in each block, in red.
    [...pos, ...neg].forEach((p, i) => pts.set(p, i * 2));
    const grain = (b: { w: number; h: number }, n: number, most: number): number => Math.min(most, Math.sqrt((b.w * b.h) / Math.max(1, n)));
    const small = grain(A, 1000 - flagged, 30) / 1.9;
    const large = grain(B, flagged, 44) / 1.9;
    stage.shape(pts, { loose: 0.7, size: small / stage.size });
    for (let i = 0; i < 1000; i++) stage.zoom[i] = i < flagged ? large / small : 1;
    for (let i = 0; i < 1000; i++) stage.tint[i] = i < f.found || (i >= flagged && i < flagged + f.missed) ? 1 : 0;
  };

  void (async () => {
    r.el.hidden = true;
    const fv = new ForkView(stage);
    fv.el.classList.add("quiet");
    fv.mount(root);
    r.onleave.push(() => fv.unmount());
    await fv.play({ ask: "1 bird in 100 is ill. The test is right 9 times in 10. This bird tests positive.", names: ["It is ill", "It is fine"], values: ["8%", "92%"], answer: 1, cloth: ["rose", "leaf"], seed: 23, next: "Why?", dry: true }, 1000);
    if (!r.alive) return;
    fv.unmount();
    r.el.hidden = false;
    stage.solo("leaf", 28, 0.5);
    stage.split = 1;
    stage.count(1000);
    r.tell("Test all 1,000.", "Ten are ill, and nine of them are caught. But the 990 healthy ones raise 99 false alarms.");
    r.el.append(read);
    arrange();
    await wait(1500);
    if (!r.alive) return;
    const line = (): void => r.tell(flag(1000, rate, good, good).chance > 0.5 ? "Now an alarm means something." : "Rare beats accurate.", "Move either one until an alarm is worth believing.");
    r.foot.append(
      slider("How common it is", 0, RATES.length - 1, 1, 3, (v) => oneIn(RATES[v]), (v) => {
        rate = RATES[v];
        line();
        arrange();
      }),
      slider("How often the test is right", 0.8, 0.999, 0.001, 0.9, (v) => `${(v * 100).toFixed(v > 0.99 ? 1 : 0)}%`, (v) => {
        good = v;
        line();
        arrange();
      }),
    );
    line();
    arrange();
  })();
  r.onsize.push(() => !r.el.hidden && read.isConnected && arrange());
  return r;
}
