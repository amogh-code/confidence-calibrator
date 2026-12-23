type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/** Makes an element. Keys starting with "on" are listeners, "class" is the class, everything else is an attribute. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  fill(e, props, kids);
  return e;
}
export function s(tag: string, props: Props = {}, ...kids: Child[]): SVGElement {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  fill(e, props, kids);
  return e;
}
function fill(e: Element, props: Props, kids: Child[]): void {
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v as EventListener);
    else e.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of kids) if (c) e.append(c);
}

/** A small tap back, on phones that can. */
export const buzz = (ms: number | number[]): void => {
  if (matchMedia("(pointer: coarse)").matches) navigator.vibrate?.(ms);
};
export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const whole = (v: number): string => Math.round(v).toLocaleString("en-US");
export const pc = (p: number): string => `${Math.round(p * 100)}%`;

/** A flock in words: exact up to a million, then rounded. */
export function birds(v: number): string {
  if (v < 1e6) return whole(Math.max(1, v));
  const [n, w] = v < 1e9 ? [v / 1e6, "million"] : v < 1e12 ? [v / 1e9, "billion"] : [v / 1e12, "trillion"];
  return `${n < 10 ? n.toFixed(1) : whole(n)} ${w}`;
}

/** How many birds to draw. True to the number up to a thousand, then it grows by a step for every doubling. */
export function drawn(flock: number, small: boolean): number {
  if (flock <= 1000) return Math.max(1, Math.round(flock));
  return Math.min(small ? 2600 : 4000, 1000 + Math.round(520 * Math.log2(flock / 1000)));
}

/** Counts from one number to another on a log scale, so losses and gains both feel their size. */
export function roll(el: HTMLElement, from: number, to: number, ms = 900): void {
  const id = String(Math.random());
  el.dataset.roll = id;
  const a = Math.log(Math.max(1, from));
  const b = Math.log(Math.max(1, to));
  const t0 = performance.now();
  const step = (): void => {
    if (el.dataset.roll !== id) return;
    const k = Math.min(1, (performance.now() - t0) / ms);
    const e = 1 - (1 - k) ** 3;
    el.textContent = k === 1 ? birds(to) : birds(Math.exp(a + (b - a) * e));
    if (k < 1) requestAnimationFrame(step);
  };
  step();
  setTimeout(() => el.dataset.roll === id && (el.textContent = birds(to)), ms + 60);
}

export function slider(label: string, min: number, max: number, step: number, value: number, show: (v: number) => string, on: (v: number) => void): HTMLLabelElement {
  const out = h("output", {}, show(value));
  const input = h("input", { type: "range", min, max, step, value, "aria-label": label });
  const paint = (): void => {
    out.textContent = show(+input.value);
    input.setAttribute("aria-valuetext", show(+input.value));
    input.style.setProperty("--at", `${((+input.value - min) / (max - min)) * 100}%`);
  };
  input.addEventListener("input", () => {
    paint();
    on(+input.value);
  });
  paint();
  return h("label", { class: "slide" }, h("span", {}, label), out, input);
}
