import { build, context } from "esbuild";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const out = "docs";
mkdirSync(out, { recursive: true });
for (const old of ["app.js", "style.css", "how.js", "how.css"]) rmSync(`${out}/${old}`, { force: true });

const PAGES = [
  ["index", "./", "Home", "Home"],
  ["product", "product.html", "Product", "Product"],
  ["about", "about.html", "About", "About"],
  ["made", "made.html", "How it’s made", "Made"],
];
const name = (long, short) => (long === short ? long : `<span class="long">${long}</span><span class="short">${short}</span>`);
/** The few pieces every page repeats, so they are written once. */
const parts = (page) => ({
  head: `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="author" content="Amogh Sai Krishnan">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<meta property="og:type" content="website">
<meta property="og:image" content="https://amogh-code.github.io/confidence-calibrator/pictures/first.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="fonts/anek-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="base.css">
<link rel="stylesheet" href="site.css">`,
  roads: `<nav class="roads" aria-label="Pages"${page === "index" ? " data-late" : ""}>${PAGES.map(([id, href, long, short]) => `<a href="${href}"${id === page ? ' aria-current="page"' : ""}>${name(long, short)}</a>`).join("")}<a class="off" href="play.html">Start</a></nav>`,
  last: `<a class="start-it" href="play.html" data-touch>Start</a>
  <ul class="facts"><li>5 minutes a flight</li><li>Phone or laptop</li><li>No sign-up, no sound</li></ul>
  <p class="ways">${PAGES.filter(([id]) => id !== page).map(([, href, long]) => `<a href="${href}">${long}</a>`).join("")}</p>`,
  signature: `<script src="https://amogh-code.github.io/signature.js" defer></script>`,
});
const copy = () => {
  cpSync("src/static", out, { recursive: true });
  for (const f of readdirSync("src/app")) {
    if (f.endsWith(".css")) cpSync(`src/app/${f}`, `${out}/${f}`);
    if (!f.endsWith(".html")) continue;
    const p = parts(f.slice(0, -5));
    writeFileSync(`${out}/${f}`, readFileSync(`src/app/${f}`, "utf8").replace(/<!--(\w+)-->/g, (all, k) => p[k] ?? all));
  }
};
const opt = {
  entryPoints: { play: "src/app/main.ts", start: "src/app/start.ts", product: "src/app/product.ts", about: "src/app/about.ts", made: "src/app/made.ts" },
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  outdir: out,
  logLevel: "info",
  loader: { ".json": "json" },
  plugins: [{ name: "copy", setup: (b) => b.onEnd(copy) }],
};
if (process.argv.includes("--serve")) {
  const c = await context(opt);
  await c.watch();
  const s = await c.serve({ servedir: out, port: 4173 });
  console.log(`http://localhost:${s.port}`);
} else await build(opt);
