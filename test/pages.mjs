/**
 * Visits every page the way people do: six screen sizes, every link, button and slider, by mouse, finger and keyboard.
 * Needs Playwright. node test/pages.mjs [address] [sizes], for example: node test/pages.mjs https://… 390x844,1440x900
 */
import { createReadStream, existsSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const type = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".webp": "image/webp", ".json": "application/json" };
const server = createServer((q, r) => {
  const f = `docs${decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html")}`;
  if (!existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { "content-type": type[extname(f)] ?? "application/octet-stream" });
  createReadStream(f).pipe(r);
}).listen(0);
const [, , address, sizes] = process.argv;
const live = address?.startsWith("http");
const base = live ? address.replace(/\/?$/, "/") : `http://localhost:${server.address().port}/`;
const SIZES = (sizes ?? "1440x900,1280x680,820x1180,390x844,360x640,320x568").split(",").map((s) => s.split("x").map(Number));
const PAGES = ["index.html", "product.html", "about.html", "made.html"];
const proxy = live && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {};
const browser = await chromium.launch({ ...proxy, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

let bad = 0;
let good = 0;
const ok = (what, v) => {
  if (v) good++;
  else {
    bad++;
    console.log("  BAD", what);
  }
};

for (const [width, height] of SIZES) {
  const touch = width <= 820;
  console.log(`${width}x${height}`);
  const c = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 });
  for (const page of PAGES) {
    const p = await c.newPage();
    const at = `${width} ${page}`;
    p.on("pageerror", (e) => ok(`${at} threw ${e.message}`, false));
    p.on("response", (r) => r.status() >= 400 && ok(`${at} ${r.status()} ${r.url()}`, false));
    await p.goto(base + page);
    await p.waitForTimeout(2600);

    // ---- the first screen ----
    const first = await p.evaluate(() => {
      const free = [];
      for (let x = 30; x < 240; x += 30)
        for (let y = innerHeight - 70; y < innerHeight - 6; y += 16)
          for (const e of document.elementsFromPoint(x, y)) {
            if (e.id === "amogh-signature") continue;
            const text = [...e.childNodes].some((n) => {
              if (n.nodeType !== 3 || !n.data.trim()) return false;
              const g = document.createRange();
              g.selectNode(n);
              return [...g.getClientRects()].some((b) => b.left <= x && b.right >= x && b.top <= y && b.bottom >= y);
            });
            if (text || e.matches("a,button,input")) free.push(e.tagName + (e.textContent ?? "").trim().slice(0, 20));
          }
      const start = [...document.querySelectorAll('a[href="play.html"]')].some((a) => {
        const b = a.getBoundingClientRect();
        return a.checkVisibility({ visibilityProperty: true }) && b.width > 30 && b.top >= 0 && b.bottom <= innerHeight;
      });
      return { free: [...new Set(free)], start };
    });
    ok(`${at}: under the name in the corner: ${first.free}`, !first.free.length);
    ok(`${at}: Start is on the first screen`, first.start);

    // ---- all the way down: pictures, width, and what is really under each control ----
    const found = await p.evaluate(
      async ([touch, wide]) => {
        const out = [];
        const two = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        document.querySelectorAll("details").forEach((d) => (d.open = true));
        for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.7) {
          scrollTo({ top: y, behavior: "instant" });
          await new Promise((r) => setTimeout(r, 160));
        }
        if (document.documentElement.scrollWidth > wide) out.push(`goes off the side: ${document.documentElement.scrollWidth} on ${wide}`);
        const shown = [...document.images].filter((i) => i.checkVisibility());
        await Promise.race([Promise.all(shown.map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 8000))]);
        for (const i of shown) if (!i.naturalWidth) out.push(`picture missing: ${i.currentSrc || i.src}`);
        let n = 0;
        for (const e of document.querySelectorAll("a,button,input,summary")) {
          if (!e.checkVisibility({ visibilityProperty: true }) || e.disabled) continue;
          e.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
          await two();
          if (!e.checkVisibility({ visibilityProperty: true })) continue;
          // Pictures that open on hover are only as wide as their slice.
          const b = [...e.getClientRects()].find((q) => q.width > 4);
          if (!b) continue;
          n++;
          const name = (e.getAttribute("aria-label") || e.textContent || e.id).trim().slice(0, 34);
          const hit = document.elementFromPoint(Math.min(wide - 2, Math.max(2, b.left + b.width / 2)), b.top + b.height / 2);
          if (hit !== e && !e.contains(hit)) out.push(`covered: ${name} by ${hit?.tagName}.${hit?.className}`);
          const inline = e.closest("p, .sureness span");
          if (touch && !inline && b.height < 43) out.push(`small: ${name} ${Math.round(b.width)}x${Math.round(b.height)}`);
          if (e.closest(".roads,.start-it") && b.right > wide + 1) out.push(`cut off: ${name}`);
        }
        return { out, n };
      },
      [touch, width],
    );
    found.out.forEach((q) => ok(`${at}: ${q}`, false));
    good += found.n;

    // ---- every slider answers to the keyboard and to a finger ----
    for (const input of await p.$$("input[type=range]")) {
      const label = await input.getAttribute("aria-label");
      const look = () => input.evaluate((e) => `${e.value}|${e.closest("section,header").innerText}`);
      await input.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
      await p.waitForTimeout(120);
      let was = await look();
      await input.focus();
      await p.keyboard.press((await input.evaluate((e) => +e.value > (+e.min + +e.max) / 2)) ? "ArrowLeft" : "ArrowRight");
      await p.waitForTimeout(90);
      ok(`${at}: "${label}" by keyboard`, (await look()) !== was);
      was = await look();
      const b = await input.boundingBox();
      const y = b.y + b.height / 2;
      const from = await input.evaluate((e) => (+e.value - e.min) / (e.max - e.min));
      const x0 = b.x + 19 + from * (b.width - 38);
      const x1 = b.x + b.width * (from > 0.5 ? 0.2 : 0.8);
      if (touch) {
        const cdp = await c.newCDPSession(p);
        const send = (t, x) => cdp.send("Input.dispatchTouchEvent", { type: t, touchPoints: x === undefined ? [] : [{ x, y }] });
        await send("touchStart", x0);
        for (let i = 1; i <= 6; i++) await send("touchMove", x0 + ((x1 - x0) * i) / 6);
        await send("touchEnd");
        await cdp.detach();
      } else {
        await p.mouse.move(x0, y);
        await p.mouse.down();
        await p.mouse.move(x1, y, { steps: 6 });
        await p.mouse.up();
      }
      await p.waitForTimeout(200);
      ok(`${at}: "${label}" by ${touch ? "finger" : "mouse"}`, (await look()) !== was);
    }

    // ---- the roads ----
    const press = async (sel) => {
      const b = await (await p.waitForSelector(sel, { state: "visible", timeout: 4000 })).boundingBox();
      touch ? await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2) : await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    };
    ok(`${at}: this page is marked`, (await p.$$eval(".roads [aria-current]", (e) => e.length)) === 1);
    const others = PAGES.filter((q) => q !== page);
    for (const next of others) {
      await p.goto(base + page);
      await p.waitForTimeout(500);
      await p.evaluate(() => scrollTo({ top: innerHeight * 1.4, behavior: "instant" }));
      await p.waitForTimeout(700);
      await press(`.roads a[href="${next === "index.html" ? "./" : next}"]`);
      await p.waitForTimeout(700);
      ok(`${at}: road to ${next}`, new RegExp(next === "index.html" ? "/(index.html)?$" : `${next}$`).test(p.url()));
    }
    await p.goto(base + page);
    await p.waitForTimeout(500);
    await p.evaluate(() => scrollTo({ top: innerHeight * 1.4, behavior: "instant" }));
    await p.waitForTimeout(900);
    await press(".roads .off");
    await p.waitForTimeout(700);
    ok(`${at}: one click to the game`, /play\.html$/.test(p.url()));
    await p.close();
  }
  await c.close();
}

// ---- every link inside the site leads somewhere ----
const p = await browser.newPage();
const links = new Set();
for (const page of [...PAGES, "how.html#limits"]) {
  await p.goto(base + page);
  await p.waitForTimeout(300);
  for (const a of await p.$$eval("a[href]", (all) => all.map((a) => a.href))) if (a.startsWith(base)) links.add(a);
}
ok("old limits link goes to About", p.url().endsWith("about.html#sure"));
for (const a of links) {
  await p.goto(base + "product.html");
  await p.goto(a);
  await p.waitForTimeout(500);
  const id = new URL(a).hash.slice(1);
  ok(`link ${a}`, !id || (a.includes("play.html") ? await p.evaluate(() => !document.querySelector(".sorry[role]") && document.querySelector("#play .ask, #rooms")) : await p.evaluate((q) => document.getElementById(q), id)));
}
console.log(`${good} fine, ${bad} bad`);
await browser.close();
server.close();
process.exitCode = bad ? 1 : 0;
