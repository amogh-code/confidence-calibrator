/**
 * Numbers for the "How it’s made" page, made by the engine the game runs. Writes src/app/made.json.
 * Run after validate: node --experimental-strip-types tools/validate/made.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fair, type Table } from "../../src/bank/questions.ts";
import { fitCurve } from "../../src/engine/curve.ts";
import { growth } from "../../src/engine/flock.ts";
import { expit, logit, Rng } from "../../src/engine/num.ts";

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

// ---- a made-up person who is far too sure, met one answer at a time ----
const rng = new Rng(11);
const truth = (c: number): number => expit(0.35 * logit(c));
const c = Array.from({ length: 200 }, () => 0.5 + 0.49 * Math.pow(rng.next(), 0.8));
const right = c.map((q) => rng.bool(truth(q)));
const grid = Array.from({ length: 26 }, (_, i) => 0.5 + (0.49 * i) / 25);
const learn = [0, 10, 20, 40, 80, 200].map((n) => {
  const cv = fitCurve({ c: c.slice(0, n), right: right.slice(0, n) }, undefined, { draws: 600 });
  const at = (q: number) => cv.curve.reduce((a, b, i) => (Math.abs(cv.grid[i] - q) < Math.abs(cv.grid[a.i] - q) ? { i, b } : a), { i: 0, b: cv.curve[0] }).b;
  return { n, mean: grid.map((q) => r3(at(q).mean)), lo: grid.map((q) => r3(at(q).lo)), hi: grid.map((q) => r3(at(q).hi)) };
});

// ---- 181 real people ----
const v = JSON.parse(readFileSync(new URL("../../docs/data/validation.json", import.meta.url), "utf8"));
const grow = (loss: number): number => Math.round(1000 * 2 ** (20 * (1 - loss / Math.LN2)));

// ---- every pair the bank could ask about, and the ones it refuses ----
const bank = JSON.parse(readFileSync(new URL("../../src/bank/bank.json", import.meta.url), "utf8")) as Table[];
const pairs = { tables: bank.length, things: 0, all: 0, fair: 0 };
for (const t of bank) {
  pairs.things += t.items.length;
  t.items.forEach((a, i) => t.items.slice(i + 1).forEach((b) => (pairs.all++, (pairs.fair += +fair(t, a, b)))));
}
const rivers = bank.find((t) => t.id === "river")!;

const out = {
  grid: grid.map(r3),
  truth: grid.map((q) => r3(truth(q))),
  learn,
  said: ["50-59", "60-69", "70-79", "80-89", "90-99", "100"].map((k) => ({ k, right: v.said[k].right, n: v.said[k].answers })),
  // Twenty forks at the average growth of each way of splitting, for answers the engine had not seen.
  twenty: { own: grow(v.heldOutLogLoss.raw), crowd: grow(v.heldOutLogLoss.crowd), engine: grow(v.heldOutLogLoss.engine) },
  honestBetter: [v.tenForks.honestBetter, v.fortyForks.honestBetter],
  pairs,
  rivers: { ...rivers, items: rivers.items },
};
writeFileSync(new URL("../../src/app/made.json", import.meta.url), JSON.stringify(out) + "\n");
console.log(out.twenty, out.honestBetter, learn.map((q) => `${q.n}: ${q.mean[20]} (${q.lo[20]}–${q.hi[20]}) true ${out.truth[20]}`).join("\n"), growth(0.8, 0.8));
