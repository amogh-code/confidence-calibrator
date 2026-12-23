/**
 * Does the engine help on people it has never met? Prints and writes docs/data/validation.json.
 *  1. Held-out prediction: learn from a person's first half, predict their second half. The prior never sees that person.
 *  2. Coverage: simulate people with known curves and count how often the 80% band holds the truth.
 *  3. Flocks: fly the 181 real people's answers.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fitCurve, type CurvePrior } from "../../src/engine/curve.ts";
import { fly, honestFlight } from "../../src/engine/flock.ts";
import { clamp, expit, logit, mean, quantile, Rng } from "../../src/engine/num.ts";
import { logLoss } from "../../src/engine/score.ts";
import { people, type Trial } from "./people.ts";
import { fitPrior } from "./prior.ts";

const P = [...people().values()].map((p) => p.knowledge);
const rng = new Rng(2026);

// ---- 0. what real people's sureness was worth ----
const said = new Map<string, [number, number]>();
for (const t of P) for (const q of t) {
  const k = q.c >= 0.995 ? "100" : q.c >= 0.9 ? "90-99" : q.c >= 0.8 ? "80-89" : q.c >= 0.7 ? "70-79" : q.c >= 0.6 ? "60-69" : "50-59";
  const v = said.get(k) ?? [0, 0];
  v[0]++; v[1] += q.right ? 1 : 0; said.set(k, v);
}
console.log("said -> right", [...said].sort().map(([k, [n, r]]) => `${k}: ${((100 * r) / n).toFixed(1)}% of ${n}`).join("  "));

// ---- 1. held-out prediction ----
const FOLD = 5;
const order = rng.shuffle(P.map((_, i) => i));
const loss = { raw: [] as number[], bins: [] as number[], crowd: [] as number[], engine: [] as number[] };
for (let f = 0; f < FOLD; f++) {
  const h = fitPrior(order.filter((_, i) => i % FOLD !== f).map((i) => P[i]));
  const prior: CurvePrior = { a: h.a, b: h.b, cov: [h.cov[0] * 2.25, h.cov[1] * 2.25, h.cov[2] * 2.25], guess: 0.5 };
  for (const i of order.filter((_, j) => j % FOLD === f)) {
    const t = rng.shuffle([...P[i]]);
    const a = t.slice(0, 20), b = t.slice(20);
    const curve = fitCurve({ c: a.map((q) => q.c), right: a.map((q) => q.right) }, prior, { draws: 1 });
    const crowd = fitCurve({ c: [], right: [] }, prior, { draws: 1 });
    const bin = (c: number): number => { // the usual way: average your own answers near this confidence
      const s = a.filter((q) => Math.abs(q.c - c) <= 0.1);
      return (s.filter((q) => q.right).length + 1) / (s.length + 2);
    };
    const l = (p: (q: Trial) => number): number => mean(b.map((q) => logLoss(clamp(p(q), 0.01, 0.99), q.right)));
    loss.raw.push(l((q) => q.c)); loss.bins.push(l((q) => bin(q.c))); loss.crowd.push(l((q) => crowd.predict(q.c))); loss.engine.push(l((q) => curve.predict(q.c)));
  }
}
const avg = Object.fromEntries(Object.entries(loss).map(([k, v]) => [k, +mean(v).toFixed(4)]));
const d = loss.raw.map((v, i) => v - loss.engine[i]);
const se = Math.sqrt(mean(d.map((v) => (v - mean(d)) ** 2)) / d.length);
const dc = loss.crowd.map((v, i) => v - loss.engine[i]);
const sec = Math.sqrt(mean(dc.map((v) => (v - mean(dc)) ** 2)) / dc.length);
console.log("held-out log loss", avg, `engine beats raw by ${mean(d).toFixed(3)} ± ${se.toFixed(3)}, beats the crowd's curve by ${mean(dc).toFixed(4)} ± ${sec.toFixed(4)}`);

// ---- 2. coverage ----
let inside = 0, cells = 0;
for (let s = 0; s < 200; s++) {
  const A = 0.03 + 0.315 * rng.normal(), B = 0.56 + 0.207 * rng.normal();
  const c = Array.from({ length: 30 }, () => clamp(Math.round((0.5 + 0.5 * rng.beta(1.2, 1)) * 100) / 100, 0.5, 0.99));
  const right = c.map((q) => rng.bool(expit(A + B * logit(q))));
  const cv = fitCurve({ c, right }, undefined, { draws: 300, seed: s });
  for (const g of [0.55, 0.65, 0.75, 0.85, 0.95]) {
    const i = cv.grid.findIndex((v) => Math.abs(v - g) < 1e-9), truth = expit(A + B * logit(g));
    cells++; if (truth >= cv.curve[i].lo && truth <= cv.curve[i].hi) inside++;
  }
}
console.log("80% band holds the truth in", ((100 * inside) / cells).toFixed(1) + "% of", cells, "checks");

// ---- 3. flocks of the 181 ----
const flocks = (n: number, reps: number) => {
  const raw: number[] = [], honest: number[] = []; let better = 0;
  for (const p of P) for (let r = 0; r < reps; r++) {
    const t = rng.shuffle([...p]).slice(0, n), c = t.map((q) => q.c), y = t.map((q) => q.right);
    const a = fly(c, y).at(-1)!; raw.push(a);
    if (r === 0) { const b = honestFlight(c, y).flock.at(-1)!; honest.push(b); if (b > a) better++; }
  }
  return { raw, honest, better: better / P.length };
};
const q = (v: number[]) => [0.1, 0.5, 0.9].map((z) => Math.round(quantile(v, z)));
const f10 = flocks(10, 25), f40 = flocks(40, 1);
console.log("10 forks", q(f10.raw), "honest", q(f10.honest), f10.better.toFixed(2)); console.log("40 forks", q(f40.raw), "honest", q(f40.honest), f40.better.toFixed(2));
// 100 real flocks after ten forks, as evenly spaced quantiles, for the picture in the app
const crowd = Array.from({ length: 100 }, (_, i) => +quantile(f10.raw, (i + 0.5) / 100).toPrecision(3));
writeFileSync(new URL("../../src/bank/crowd.json", import.meta.url), JSON.stringify(crowd) + "\n");
mkdirSync(new URL("../../docs/data/", import.meta.url), { recursive: true });
writeFileSync(new URL("../../docs/data/validation.json", import.meta.url), JSON.stringify({
  people: P.length, said: Object.fromEntries([...said].sort().map(([k, [n, r]]) => [k, { answers: n, right: +(r / n).toFixed(3) }])),
  heldOutLogLoss: avg, engineBeatsRaw: [+mean(d).toFixed(4), +se.toFixed(4)], engineBeatsCrowd: [+mean(dc).toFixed(4), +sec.toFixed(4)], bandCoverage80: +(inside / cells).toFixed(3),
  tenForks: { raw: q(f10.raw), honest: q(f10.honest), honestBetter: +f10.better.toFixed(2) }, fortyForks: { raw: q(f40.raw), honest: q(f40.honest), honestBetter: +f40.better.toFixed(2) },
}, null, 1) + "\n");
