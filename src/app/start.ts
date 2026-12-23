import { groundOf } from "./cloth.ts";
import { bands } from "./loom.ts";
import { spell } from "./spell.ts";
import { calm, Stage } from "./stage.ts";
import { memory } from "./store.ts";
import { h, s, wait } from "./ui.ts";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const hero = $("hero");

// ---------- coming back ----------

if (memory.home.length || memory.seen.length) $("skip").textContent = "Welcome back. Skip to the rooms";
window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  const free = document.activeElement === document.body || !document.activeElement;
  if (e.key === "Enter" && free) $<HTMLAnchorElement>("go").click();
  if (e.key === "Escape") $<HTMLAnchorElement>("skip").click();
});

// ---------- the ten-second story ----------

/** Birds sent to the wrong road, so the demo ends with half of them home: 1,000 × 2 × 25%. */
const RIGHT = 0.25;

function story(): void {
  let st: Stage;
  const canvas = $<HTMLCanvasElement>("cloth");
  try {
    st = new Stage(canvas, false);
  } catch {
    return hero.classList.add("still");
  }
  const roads = [$("ra"), $("rb")].map((el) => ({ el, name: el.querySelector("b")!, note: el.querySelector("i")! }));
  const home = $("rh");
  const acts = [...$("acts").children] as HTMLElement[];
  const words = hero.querySelector<HTMLElement>(".words")!;
  let share = 0.5;
  let act = 0;
  /** The part of the cloth the story may use, along the split. */
  let lo = 0;
  let hi = 1;

  const measure = (): void => {
    st.resize();
    hero.style.setProperty("--hem", `${st.hem}px`);
    st.size = st.w < 700 ? 8 : 10;
    const top = canvas.getBoundingClientRect().top;
    const a = acts[act].getBoundingClientRect();
    if (st.turned) {
      lo = words.getBoundingClientRect().bottom - top + 6;
      hi = a.top - top - 8;
      st.zone = { from: lo + 48, to: hi - 74, a: 26, b: st.w - 26 };
    } else {
      lo = st.w * 0.45;
      hi = st.w - st.hem * 0.9;
      st.zone = { from: lo + 10, to: hi, a: st.h * 0.16, b: Math.max(st.h * 0.4, a.top - top - 130) };
    }
    laid = "";
    aim(true);
  };
  const aim = (now = false): void => {
    const S = st.turned ? st.h : st.w;
    const x = act === 2 ? 1.12 : (lo + (hi - lo) * share) / S;
    if (now) st.seam.set(x);
    else st.seam.to = x;
    st.split = act === 2 ? 1 : act === 1 ? 1 : share;
  };

  let laid = "";
  /** The surer you are, the wider and heavier the name. */
  const place = (): void => {
    const S = st.turned ? st.h : st.w;
    const at = Math.max(0, Math.min(1, (st.seam.x * S - lo) / (hi - lo)));
    const key = at.toFixed(3) + act;
    if (key === laid) return;
    laid = key;
    roads.forEach((r, i) => {
      const q = i ? 1 - at : at;
      const k = Math.max(0, Math.min(1, (q - 0.1) / 0.8));
      const px = st.turned ? 19 + 24 * k : 22 + Math.min(64, st.w * 0.05) * k;
      r.name.style.cssText = `font-size:${px.toFixed(1)}px;font-variation-settings:"wdth" ${(78 + 47 * k).toFixed(0)},"wght" ${(420 + 380 * k).toFixed(0)}`;
      let x: number;
      let y: number;
      if (st.turned) {
        x = st.w / 2;
        y = i ? hi - 26 : lo + 24;
      } else {
        const m = r.el.offsetWidth / 2;
        const s0 = lo + (hi - lo) * at;
        x = i ? (s0 + hi) / 2 : (lo + s0) / 2;
        x = Math.max(lo + m, Math.min(st.w - st.hem - 12 - m, x));
        y = st.zone.b + 54;
      }
      r.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
    });
  };
  st.tick = place;

  const number = (): void => {
    const box = st.turned ? { x: 40, y: lo + 6, w: st.w - 80, h: (hi - lo) * 0.62 } : { x: lo + 24, y: st.h * 0.13, w: hi - lo - 60, h: st.zone.b - st.h * 0.13 - 6 };
    const pts = spell("500", box, 1000);
    // The size that lets neighbours almost touch.
    st.shape(pts, { loose: 0.8, size: Math.max(0.45, Math.min(1, box.h / 330)) });
    home.style.transform = `translate(${box.x + box.w / 2}px,${box.y + box.h + (st.turned ? 24 : 44)}px) translate(-50%,-50%)`;
  };

  /** Plays one act. The three together are the whole game. */
  const stage = (n: number): void => {
    act = n;
    hero.classList.toggle("three", n === 2);
    // The cloth under the signature, so that it can match.
    hero.style.backgroundColor = st.turned && n < 2 ? groundOf("teal") : groundOf("turmeric");
    acts.forEach((a, i) => a.classList.toggle("on", i === n));
    st.free();
    if (n < 2) {
      st.weave(0, "turmeric", 3);
      st.weave(1, "teal", 8, st.turned ? 0 : 1);
    }
    if (n === 0) {
      share = 0.5;
      st.reshuffle();
      st.split = 0.5;
      st.count(1000);
      st.fray.to = 1;
      roads.forEach((r) => (r.note.textContent = "50%"));
      aim();
    } else if (n === 1) {
      if (st.n !== 1000 || st.split !== RIGHT) {
        st.split = RIGHT;
        st.count(1000);
        st.step(16);
      }
      st.lose(1);
      share = 0.8;
      roads[0].note.textContent = "3.3 million km²";
      roads[1].note.textContent = "2.8 million km²";
      st.fray.to = 0.12;
      aim();
      void wait(300).then(() => act === 1 && st.count(500));
    } else {
      st.solo("turmeric", 3);
      aim();
      number();
    }
  };
  const lean = (): void => {
    share = RIGHT;
    roads[0].note.textContent = "25%";
    roads[1].note.textContent = "75%";
    st.fray.to = 0.75;
    aim();
  };

  const LAST = [3600, 3200, 3400];
  let clock = 0;
  let leaned = false;
  const begin = (n: number): void => {
    clock = 0;
    leaned = false;
    stage(n);
  };
  const beat = (dt: number): void => {
    place();
    clock += dt * 1000;
    const k = Math.min(1, clock / LAST[act]);
    (acts[act].firstElementChild as HTMLElement).style.setProperty("--k", k.toFixed(3));
    if (act === 0 && !leaned && clock > 1100) {
      leaned = true;
      lean();
    }
    if (k === 1 && !calm.matches) {
      (acts[act].firstElementChild as HTMLElement).style.setProperty("--k", "0");
      begin((act + 1) % 3);
    }
  };
  acts.forEach((a, i) =>
    a.firstElementChild!.addEventListener("click", () => {
      acts.forEach((b) => (b.firstElementChild as HTMLElement).style.setProperty("--k", "0"));
      begin(i);
    }),
  );

  void Promise.race([document.fonts.load('800 40px "Anek Latin"'), wait(1200)]).then(() => {
    measure();
    begin(0);
    st.tick = beat;
    canvas.classList.add("on");
    // Fly only while someone can see it.
    let seen = true;
    const rest = (): void => (seen && !document.hidden ? st.start() : st.stop());
    new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      rest();
    }).observe(canvas);
    document.addEventListener("visibilitychange", rest);
    rest();
    let w = innerWidth;
    let timer = 0;
    addEventListener("resize", () => {
      // A phone's address bar changes the height all the time. Only a new width needs a new layout.
      if (innerWidth === w && st.turned) return;
      w = innerWidth;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        measure();
        begin(act);
      }, 120);
    });
  });
}
story();

// ---------- one guess ----------

function guess(): void {
  const TRUTH = 8;
  const box = $("guess");
  const field = $("flock");
  const input = $<HTMLInputElement>("many");
  const out = $<HTMLOutputElement>("said");
  const check = $<HTMLButtonElement>("check");
  const cells = Array.from({ length: 100 }, () => h("i", {}, s("svg", { viewBox: "-1 -1.05 2 2.1", "aria-hidden": "true" }, s("use", { href: "#bird", x: -1, y: -1.05, width: 2, height: 2.1 }))));
  field.append(...cells);
  const draw = (): void => {
    const v = +input.value;
    out.textContent = String(v);
    input.setAttribute("aria-valuetext", `${v} in 100`);
    cells.forEach((c, i) => c.classList.toggle("me", i < v));
  };
  const touched = (): void => {
    check.disabled = false;
    draw();
  };
  input.addEventListener("input", touched);
  field.addEventListener("click", (e) => {
    if (input.disabled) return;
    const i = cells.indexOf((e.target as Element).closest("i") as HTMLElement);
    if (i < 0) return;
    input.value = String(i + 1);
    touched();
  });
  draw();
  check.addEventListener("click", () => {
    const mine = +input.value;
    input.disabled = true;
    box.classList.add("done");
    cells.slice(0, TRUTH).forEach((c, i) => setTimeout(() => c.classList.add("yes"), calm.matches ? 0 : i * 90));
    const t0 = performance.now();
    const tick = (t: number): void => {
      const k = calm.matches ? 1 : Math.min(1, (t - t0) / 800);
      out.textContent = String(Math.round(mine + (TRUTH - mine) * (1 - (1 - k) ** 3)));
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    $("why").textContent = `${mine === TRUTH ? "Exactly right. " : ""}And these were the answers they had no doubt about.`;
  });
}
guess();

// ---------- three hanging cloths ----------

const hung = [...$("hung").children] as HTMLElement[];
for (const li of hung) {
  const show = (): void => hung.forEach((q) => q.classList.toggle("on", q === li));
  li.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && show());
  li.addEventListener("focusin", show);
}

// ---------- Start follows you down the page ----------

{
  const seen = new Set<Element>();
  const io = new IntersectionObserver((es) => {
    for (const e of es) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target);
    $("float").classList.toggle("show", !seen.size);
  });
  document.querySelectorAll(".start-it:not(.float), #guess").forEach((b) => io.observe(b));
}

bands();

// The game is small. Fetch it while they read, so Start is instant.
addEventListener("load", () =>
  setTimeout(() => {
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    for (const f of ["play.js", "play.css", "play.html"]) document.head.append(h("link", { rel: "prefetch", href: f }));
  }, 1500),
);
