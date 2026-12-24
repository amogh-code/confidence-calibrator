import { factor } from "../engine/flock.ts";
import { site } from "./site.ts";
import { calm, Stage } from "./stage.ts";
import { pc, roll, slider, wait, whole } from "./ui.ts";

const $ = (id: string): HTMLElement => document.getElementById(id)!;

/** One answer, marked twice. The exam only asks if it was right. The flock also asks how sure you were. */
function take(): void {
  const box = $("take");
  const canvas = $("halves") as HTMLCanvasElement;
  let st: Stage | null = null;
  try {
    st = new Stage(canvas, false);
  } catch {
    box.classList.add("still");
  }
  let sure = 0.99;
  let right = false;
  let shown = 0;
  const left = (): number => Math.round(1000 * factor(sure, right));

  const show = (): void => {
    const n = left();
    box.classList.toggle("passed", right);
    $("stroke").setAttribute("d", right ? "M-42 4-12 36 44-34" : "M-36-36 36 36M36-36-36 36");
    $("mark").textContent = right ? "1 mark" : "0 marks";
    if (shown && Math.abs(n - shown) > 400) roll($("home"), shown, n, 600);
    else {
      delete $("home").dataset.roll;
      $("home").textContent = whole(n);
    }
    shown = n;
    if (!st) return;
    if (n < st.n) st.shed(n);
    else st.count(n);
  };
  $("hold").append(
    slider("How sure you were", 0.51, 0.99, 0.01, sure, pc, (v) => {
      sure = v;
      show();
    }),
  );
  const flips = [...box.querySelectorAll<HTMLButtonElement>(".flip button")];
  for (const b of flips)
    b.addEventListener("click", () => {
      right = b.dataset.right === "1";
      flips.forEach((q) => q.setAttribute("aria-pressed", String(q === b)));
      show();
    });

  const measure = (): void => {
    if (!st) return;
    st.resize();
    const b = box.getBoundingClientRect();
    const here = $("here").getBoundingClientRect();
    const words = $("here").querySelector("p")!.getBoundingClientRect();
    const hold = $("hold").getBoundingClientRect();
    st.split = 0;
    st.size = st.w < 700 ? 9 : 13;
    if (st.w < 821) {
      const seam = (here.top - b.top) / st.h;
      st.turned = true;
      st.seam.set(seam);
      st.zone = { from: words.bottom - b.top + 6, to: hold.top - b.top - 8, a: 24, b: st.w - 24 };
    } else {
      st.seam.set(0.5);
      st.zone = { from: st.w * 0.5 + 30, to: st.w - st.hem - 10, a: here.top - b.top + 40, b: words.top - b.top - 8 };
    }
    st.fray.set(0.42);
  };
  show();
  void Promise.race([document.fonts.load('800 40px "Anek Latin"'), wait(1200)]).then(() => {
    if (!st) return;
    const stage = st;
    measure();
    stage.weave(0, "milk", 77, innerWidth > 820 ? 1 : 0);
    stage.weave(1, "sky", 41, innerWidth > 820 ? 1 : 0);
    stage.count(1000, true);
    if (calm.matches) stage.step(16);
    // First the whole flock, then what a certain wrong answer leaves of it.
    void wait(1500).then(show);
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
      timer = window.setTimeout(measure, 120);
    });
  });
}
take();
site();
