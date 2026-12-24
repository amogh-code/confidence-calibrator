import data from "./made.json" with { type: "json" };
import { site } from "./site.ts";
import { Stage } from "./stage.ts";
import { slider, wait } from "./ui.ts";

const $ = (id: string): HTMLElement => document.getElementById(id)!;

/** Six ways of being sure, and how often each of them was right. A hundred birds stand for a hundred answers. */
const SAID = [
  { say: "“I’m 50% sure.”", mark: "50 to 59%" },
  { say: "“I’m 60% sure.”", mark: "60 to 69%" },
  { say: "“I’m 70% sure.”", mark: "70 to 79%" },
  { say: "“I’m 80% sure.”", mark: "80 to 89%" },
  { say: "“I’m 90% sure.”", mark: "90 to 99%" },
  { say: "“I’m 100% sure.”", mark: "100%" },
].map((q, i) => ({ ...q, right: Math.round(data.said[i].right * 100) }));

function sure(): void {
  const box = $("sure");
  const quote = $("quote");
  const ok = $("ok");
  const no = $("no");
  const canvas = $("field") as HTMLCanvasElement;
  let st: Stage | null = null;
  try {
    st = new Stage(canvas, false);
  } catch {
    box.classList.add("still");
  }
  let at = 4;

  const say = (): void => {
    const q = SAID[at];
    const k = at / 5;
    quote.textContent = q.say;
    quote.style.fontVariationSettings = `"wdth" ${76 + 49 * k}, "wght" ${380 + 420 * k}`;
    ok.firstElementChild!.textContent = String(q.right);
    no.firstElementChild!.textContent = String(100 - q.right);
  };
  /** The right ones keep formation. The wrong ones, in red, drop out of it. */
  const place = (): void => {
    const b = box.getBoundingClientRect();
    const right = SAID[at].right;
    const wrong = 100 - right;
    const tall = b.width < 821;
    const low = $("sure").querySelector(".saying")!.getBoundingClientRect().top - b.top;
    const top = box.querySelector("h1")!.getBoundingClientRect();
    // The room the birds have: beside the words on a laptop, between them on a phone.
    const f = tall ? { x: 22, y: top.bottom - b.top + 14, w: b.width - 44, h: low - (top.bottom - b.top) - 20 } : { x: b.width * 0.61, y: 54 + b.height * 0.06, w: b.width * 0.35, h: b.height * 0.94 - 54 - 44 };
    const label = tall ? 66 : 0;
    const w = f.w - label;
    // As many birds in a row as makes them biggest.
    let cols = 10;
    let step = 0;
    let rows = 1;
    for (const c of tall ? [8, 9, 10, 12, 14, 16, 18, 20] : [10]) {
      const n = Math.ceil(right / c) + Math.ceil(wrong / c) + 0.9;
      const q = Math.min(w / c, f.h / n);
      if (q > step) [cols, step, rows] = [c, q, n];
    }
    const row = Math.min(f.h / rows, step * 1.05);
    const x0 = f.x + label + (w - step * cols) / 2;
    const pts = new Float32Array(200);
    for (let i = 0; i < 100; i++) {
      const bad = i >= right;
      const j = bad ? i - right : i;
      const r = Math.floor(j / cols) + (bad ? Math.ceil(right / cols) + 0.9 : 0);
      pts[2 * i] = x0 + ((j % cols) + 0.5) * step;
      pts[2 * i + 1] = f.y + (r + 0.5) * row;
    }
    const y1 = f.y + (Math.ceil(right / cols) * row) / 2;
    const y2 = f.y + (Math.ceil(right / cols) + 0.9 + Math.ceil(wrong / cols) / 2) * row;
    for (const [el, y] of [[ok, y1], [no, y2]] as const) el.style.transform = tall ? `translate(${f.x}px,${y}px) translate(0,-50%)` : `translate(${x0 - 26}px,${y}px) translate(-100%,-50%)`;
    if (!st) return;
    st.size = Math.max(6, Math.min(step, row) * 0.5);
    st.shape(pts, { loose: 2.2 });
    for (let i = 0; i < 100; i++) st.tint[i] = i >= right ? 1 : 0;
  };
  const dial = slider("How sure they said", 0, 5, 1, at, (v) => SAID[v].mark, (v) => {
    at = v;
    say();
    place();
  });
  $("dial").append(dial);
  say();

  void Promise.race([document.fonts.load('800 40px "Anek Latin"'), wait(1200)]).then(() => {
    st?.resize();
    st?.solo("leaf", 23, innerWidth > 820 ? 0.9 : 0);
    st?.seam.set(1.12);
    st?.count(100, true);
    place();
    if (!st) return;
    const stage = st;
    let seen = true;
    const rest = (): void => (seen && !document.hidden ? stage.start() : stage.stop());
    new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      rest();
    }).observe(canvas);
    document.addEventListener("visibilitychange", rest);
    let w = innerWidth;
    let timer = 0;
    addEventListener("resize", () => {
      if (innerWidth === w && innerWidth < 821) return;
      w = innerWidth;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        stage.resize();
        place();
      }, 120);
    });
  });
}
sure();
site();
