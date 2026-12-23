import { build, context } from "esbuild";
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";

const out = "docs";
mkdirSync(out, { recursive: true });
for (const old of ["app.js", "style.css"]) rmSync(`${out}/${old}`, { force: true });
const copy = () => {
  cpSync("src/static", out, { recursive: true });
  for (const f of readdirSync("src/app").filter((f) => /\.(html|css)$/.test(f))) cpSync(`src/app/${f}`, `${out}/${f}`);
};
const opt = {
  entryPoints: { play: "src/app/main.ts", start: "src/app/start.ts", how: "src/app/how.ts" },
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
