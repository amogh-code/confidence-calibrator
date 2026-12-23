import { breakEven, SCHEMES, worth } from "../../engine/exam.ts";
import { openRoom, space, type Room } from "../room.ts";
import type { Stage } from "../stage.ts";
import { h, pc } from "../ui.ts";

/** Guess or leave it blank? Cross out what you know is wrong and see what a guess is worth. */
export function examRoom(stage: Stage, root: HTMLElement, leave: () => void): Room {
  const r = openRoom(stage, root, "lilac", 61, leave);
  const out = [false, false, false, false];
  const sheet = h("div", { class: "sheet" });
  const rows = h("div", { class: "marks" });
  r.el.append(sheet, rows);
  const bubbles = ["A", "B", "C", "D"].map((t, i) =>
    h(
      "button",
      {
        class: "bubble",
        type: "button",
        "data-touch": true,
        "aria-pressed": "false",
        onclick: () => {
          if (!out[i] && out.filter(Boolean).length === 3) return;
          out[i] = !out[i];
          show();
        },
      },
      t,
    ),
  );
  sheet.append(...bubbles);
  /** Birds roost on the answers that are still possible. */
  const roost = (): void => {
    const live = bubbles.filter((_, i) => !out[i]).map((b) => b.getBoundingClientRect());
    const n = 720;
    const pts = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const b = live[i % live.length];
      const j = Math.floor(i / live.length);
      const a = j * 2.39996;
      const m = n / live.length;
      const d = b.width / 2 + 7 + Math.min(44, stage.w * 0.045) * Math.pow(j / m, 0.8);
      pts[2 * i] = b.left + b.width / 2 + d * Math.cos(a);
      pts[2 * i + 1] = b.top + b.height / 2 + d * Math.sin(a);
    }
    stage.shape(pts, { loose: 1.2, size: 0.62 });
  };
  const show = (): void => {
    const left = 4 - out.filter(Boolean).length;
    const p = 1 / left;
    bubbles.forEach((b, i) => {
      b.setAttribute("aria-pressed", String(out[i]));
      b.setAttribute("aria-label", `Answer ${"ABCD"[i]}, ${out[i] ? "crossed out" : `${pc(p)} chance`}`);
    });
    rows.replaceChildren(
      ...SCHEMES.map((q) => {
        const v = 100 * worth(q, p);
        const zero = Math.abs(v) < 0.5;
        return h("div", { class: "mark" }, h("span", {}, q.name), h("i", { style: `width:${Math.max(0.6, (100 * v) / 400)}%` }), h("b", {}, zero ? "0" : `+${Math.round(v)}`));
      }),
    );
    r.tell(["", "You know it.", "Two left. Always answer.", "One crossed out. Answer.", "No idea? In NEET, guess anyway."][left], left === 4 ? "Marks from 100 pure guesses. Now cross out an answer you know is wrong." : `Marks from 100 answers like this one, at ${pc(p)} each.`);
    requestAnimationFrame(roost);
  };
  r.foot.append(
    h("details", { class: "maths" }, h("summary", {}, "When to leave it blank"), ...SCHEMES.map((q) => h("p", {}, `${q.name}: +${q.win} right, −${q.lose === 1 ? "1" : "⅔"} wrong. Answer when your honest chance is above ${pc(breakEven(q))}.`)), h("p", {}, "The catch is the word honest. People who feel 90% sure are right about 81% of the time. Schemes change, so check this year's paper.")),
  );
  stage.count(720);
  show();
  r.onsize.push(roost);
  void space;
  return r;
}
