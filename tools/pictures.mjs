/**
 * Takes the pictures on the site from the real game, at laptop and phone size. Nothing in them is mocked.
 * Needs Playwright. Run after a build: node tools/pictures.mjs [name ...]
 */
import { createReadStream, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const only = process.argv.slice(2);
const out = "src/static/pictures";
mkdirSync(out, { recursive: true });
const type = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".webp": "image/webp", ".json": "application/json" };
const server = createServer((q, r) => {
  const f = `docs${decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html")}`;
  if (!existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { "content-type": type[extname(f)] ?? "application/octet-stream" });
  createReadStream(f).pipe(r);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const coder = await browser.newPage();

/** PNG in, WebP out, with the browser's own encoder. */
async function keep(png, name, width) {
  const b64 = await coder.evaluate(
    async ([src, w]) => {
      const i = new Image();
      i.src = `data:image/png;base64,${src}`;
      await i.decode();
      const c = document.createElement("canvas");
      c.width = w;
      c.height = Math.round((i.height * w) / i.width);
      const g = c.getContext("2d");
      g.imageSmoothingQuality = "high";
      g.drawImage(i, 0, 0, c.width, c.height);
      return c.toDataURL("image/webp", 0.8).split(",")[1];
    },
    [png.toString("base64"), width],
  );
  const bytes = Buffer.from(b64, "base64");
  writeFileSync(`${out}/${name}.webp`, bytes);
  console.log(name, Math.round(bytes.length / 1024), "KB");
}

const wait = (p, ms) => p.waitForTimeout(ms);
/** Pulls the seam to a share of the screen. */
async function pull(p, share) {
  const { width: w, height: h } = p.viewportSize();
  await p.mouse.move(w / 2, h / 2);
  await p.mouse.down();
  await (h > w * 1.05 ? p.mouse.move(w / 2, h * share, { steps: 5 }) : p.mouse.move(w * share, h / 2, { steps: 5 }));
  await p.mouse.up();
}
const press = (p) => p.click(".go");

const SHOTS = {
  "do-1": { at: "play.html", hide: ".go,.dots,.keys", run: async (p, tall) => (await pull(p, tall ? 0.66 : 0.7), await wait(p, 2200)) },
  "do-2": { at: "play.html", hide: ".go,.dots,.keys", run: async (p, tall) => (await pull(p, tall ? 0.66 : 0.7), await wait(p, 900), await p.evaluate(() => document.querySelector(".go").click()), await wait(p, 560)) },
  "do-3": {
    at: "play.html",
    hide: ".down",
    run: async (p) => {
      for (const s of [0.1, 0.3, 0.35, 0.1, 0.2, 0.9, 0.3, 0.6, 0.1, 0.6]) {
        await pull(p, s);
        await press(p);
        await wait(p, 500);
        await press(p);
        await wait(p, 800);
      }
      await wait(p, 6000);
    },
  },
  "room-eyes": { at: "play.html#eyes", run: (p) => wait(p, 1250), hide: ".dots,.keys,.go,.count", ready: ".look" },
  "room-split": {
    at: "play.html#split",
    run: async (p) => {
      const { width: w, height: h } = p.viewportSize();
      await p.mouse.move(w * 0.1, h * 0.6);
      await p.mouse.down();
      await p.mouse.move(w * 0.96, h * 0.6, { steps: 30 });
      await p.mouse.move(w * 0.86, h * 0.6, { steps: 8 });
      await p.mouse.up();
      await wait(p, 2500);
    },
  },
  "room-rare": { at: "play.html#rare", run: async (p) => (await press(p), await wait(p, 700), await press(p), await wait(p, 4500)) },
  "room-rings": { at: "play.html#rings", run: async (p) => (await wait(p, 400), await press(p), await wait(p, 6500), await press(p), await wait(p, 900)) },
  "room-exam": { at: "play.html#exam", run: async (p) => (await p.click(".bubble:nth-child(2)"), await wait(p, 2500)) },
  "room-plane": {
    at: "play.html#plane",
    run: async (p, tall) => {
      const { width: w, height: h } = p.viewportSize();
      await wait(p, 1200);
      for (const [x, y] of tall ? [[0.5, 0.35]] : [[0.42, 0.5]]) await p.mouse.click(w * x, h * y);
      await wait(p, 2600);
    },
  },
  "room-long": { at: "play.html#long", hide: ".go,.dots,.keys", run: async (p) => (await pull(p, 0.66), await wait(p, 2200)) },
  "door-product": { at: "product.html", hide: ".roads", run: (p) => wait(p, 2500) },
  "door-about": { at: "about.html", hide: ".roads", run: async (p) => (await p.$eval("#hold input", (e) => ((e.value = 0.7), e.dispatchEvent(new Event("input")))), await wait(p, 3000)) },
  "door-made": { at: "made.html", hide: ".roads,.names,.clock", run: (p) => wait(p, 4000) },
};

for (const [name, shot] of Object.entries(SHOTS)) {
  if (only.length && !only.includes(name)) continue;
  for (const tall of [false, true]) {
    const wide = name.startsWith("do-") ? [960, 900] : [1200, 750];
    const [width, height] = tall ? [390, name.startsWith("room") ? 740 : 600] : wide;
    const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    // The same birds and the same questions every time.
    await p.addInitScript(() => {
      let s = 12345;
      Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
      Date.now = () => 1766500000000;
    });
    await p.route("**/signature.js", (r) => r.fulfill({ contentType: "text/javascript", body: "" }));
    await p.goto(base + shot.at);
    await p.addStyleTag({ content: `.out,.gone${shot.hide ? `,${shot.hide}` : ""}{visibility:hidden!important}` });
    if (shot.ready) await p.waitForSelector(shot.ready);
    else await wait(p, 2000);
    await shot.run(p, tall);
    await keep(await p.screenshot(), tall ? `${name}-p` : name, tall ? (name.startsWith("room") ? 420 : 660) : wide[0]);
    await p.close();
  }
}

if (!only.length || only.includes("curve")) {
  // Thirty answers from a made-up person who is too sure, read by the real page.
  const p = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });
  await p.goto(`${base}made.html`);
  await p.evaluate(() => {
    let s = 7;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const facts = Array.from({ length: 30 }, () => {
      const c = 0.5 + 0.49 * r() ** 0.7;
      return { c, right: r() < 0.5 + (c - 0.5) * 0.6, topic: "x" };
    });
    localStorage.setItem("flock-home-1", JSON.stringify({ facts, eyes: [], home: [812], long: [], seen: [] }));
  });
  await p.goto(`${base}play.html#you`);
  await wait(p, 4500);
  await p.evaluate(() => document.querySelector("svg.curve").scrollIntoView({ block: "center" }));
  await wait(p, 500);
  const b = await (await p.$(".pairup > div")).boundingBox();
  await keep(await p.screenshot({ clip: { x: b.x - 24, y: b.y - 24, width: b.width + 48, height: b.height + 36 } }), "curve", 1040);
}
await browser.close();
server.close();
