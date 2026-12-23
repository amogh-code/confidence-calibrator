import type { Stage } from "./stage.ts";
import type { WayName } from "./cloth.ts";
import { h } from "./ui.ts";

/** What every room gets: the birds, a place to put its controls, and a way out. */
export interface Room {
  stage: Stage;
  el: HTMLElement;
  title: HTMLElement;
  line: HTMLElement;
  foot: HTMLElement;
  /** Changes the big sentence and the short line under it. */
  tell(title: string, line?: string): void;
  /** The one main button. Resolves when pressed. */
  press(label: string): Promise<void>;
  leave(): void;
  /** Runs when the room closes. */
  onleave: (() => void)[];
  onsize: (() => void)[];
  alive: boolean;
}

export function openRoom(stage: Stage, root: HTMLElement, cloth: WayName, seed: number, leave: () => void): Room {
  const title = h("h1", { class: "ask" });
  const line = h("p", { class: "sub" });
  const foot = h("div", { class: "foot" });
  const el = h("div", { class: "room" }, h("header", {}, title, line), foot);
  root.replaceChildren(el);
  stage.free();
  stage.solo(cloth, seed);
  stage.split = 1;
  const r: Room = {
    stage,
    el,
    title,
    line,
    foot,
    onleave: [],
    onsize: [],
    alive: true,
    leave,
    tell(t, l = "") {
      title.textContent = t;
      line.textContent = l;
    },
    press(label) {
      return new Promise((ok) => {
        const b = h("button", { class: "go", type: "button", "data-touch": true }, label);
        b.addEventListener("click", () => {
          b.remove();
          ok();
        });
        el.append(b);
        b.focus({ preventScroll: true });
      });
    },
  };
  return r;
}

/** Free space between the heading and the controls, in px. */
export function space(r: Room, pad = 16): { x: number; y: number; w: number; h: number } {
  const top = r.el.querySelector("header")!.getBoundingClientRect().bottom + pad;
  const foot = r.foot.childElementCount ? r.foot.getBoundingClientRect().top - pad : r.stage.h - 90;
  const left = r.stage.turned ? 20 : r.stage.hem + 34;
  const right = r.stage.turned ? 20 : 48;
  r.el.style.setProperty("--below", `${top - pad + 10}px`);
  return { x: left, y: top, w: r.stage.w - left - right, h: Math.max(60, foot - top) };
}
