import assert from "node:assert/strict";
import { test } from "node:test";
import { fitCurve } from "../src/engine/curve.ts";
import { breakEven, SCHEMES, worth } from "../src/engine/exam.ts";
import { entropy, factor, fly, growth, honestFlight, kl } from "../src/engine/flock.ts";
import { clamp, expit, logit, Rng } from "../src/engine/num.ts";
import { corp, pav } from "../src/engine/corp.ts";
import { flag } from "../src/engine/rare.ts";
import { atTemp, colderIsWorse, fitRings, FLIGHTS } from "../src/engine/rings.ts";
import { bestPatrol, chance, lookedAndMissed, patrol, sea } from "../src/engine/search.ts";

const near = (a: number, b: number, e = 1e-9): void => assert.ok(Math.abs(a - b) <= e, `${a} is not within ${e} of ${b}`);

test("half and half keeps the flock, a sure right doubles it, a sure wrong leaves almost nobody", () => {
  near(factor(0.5, true), 1);
  near(factor(0.5, false), 1);
  near(fly([1], [true])[1], 1998);
  near(fly([1], [false])[1], 2);
});

test("honesty is the fastest way to grow, at every level of knowledge", () => {
  for (let p = 0.5; p < 0.99; p += 0.03) {
    let best = 0;
    for (let s = 0.5; s <= 0.99; s += 0.001) if (growth(s, p) > growth(best || 0.5, p)) best = s;
    near(best || 0.5, p, 0.0011);
  }
});

test("growth = 1 − doubt − dishonesty", () => {
  for (const [p, s] of [[0.8, 0.8], [0.8, 0.95], [0.6, 0.51], [0.97, 0.7]]) near(growth(s, p), 1 - entropy(p) - kl(p, s), 1e-12);
});

test("the curve finds an overconfident person and an underconfident one", () => {
  const make = (a: number, b: number, seed: number) => {
    const r = new Rng(seed);
    const c = Array.from({ length: 300 }, () => 0.5 + 0.49 * r.next());
    return fitCurve({ c, right: c.map((q) => r.bool(expit(a + b * logit(q)))) }, undefined, { draws: 200 });
  };
  const over = make(0, 0.35, 1);
  const under = make(0.8, 1.1, 2);
  assert.ok(over.pOver > 0.95 && over.over.lo > 0);
  assert.ok(under.pOver < 0.05 && under.over.hi < 0);
  near(over.predict(0.9), expit(0.35 * logit(0.9)), 0.06);
});

test("the curve never says that being surer makes you less often right", () => {
  const r = new Rng(4);
  const c = Array.from({ length: 40 }, () => 0.5 + 0.49 * r.next());
  const cv = fitCurve({ c, right: c.map((q) => r.bool(1.4 - q)) }, undefined, { draws: 100 });
  for (let i = 1; i < cv.curve.length; i++) assert.ok(cv.curve[i].mean >= cv.curve[i - 1].mean - 1e-12);
});

test("an honest flight never peeks at the answer it is splitting", () => {
  const c = [0.9, 0.8, 0.7, 0.95, 0.6, 0.85, 0.9, 0.75, 0.99, 0.65, 0.8, 0.9];
  const right = c.map((_, i) => i % 4 !== 0);
  const a = honestFlight(c, right, undefined, 12);
  const flipped = right.map((v, i) => (i === 3 ? !v : v));
  near(a.p[3], honestFlight(c, flipped, undefined, 12).p[3], 1e-12);
});

test("honest splits rescue a reckless person over many forks", () => {
  const r = new Rng(9);
  const c = Array.from({ length: 200 }, () => 0.97);
  const right = c.map(() => r.bool(0.7));
  assert.ok(honestFlight(c, right).flock.at(-1)! > fly(c, right).at(-1)! * 1000);
});

test("the Brier split adds up", () => {
  const r = new Rng(3);
  const p = Array.from({ length: 200 }, () => Math.round(20 * r.next()) / 20);
  const q = corp(p, p.map((v) => +r.bool(clamp(v * 0.7 + 0.1, 0, 1))));
  near(q.brier, q.mcb - q.dsc + q.unc, 1e-12);
  assert.ok(q.mcb >= 0 && q.dsc >= 0);
  assert.deepEqual([...pav([1, 3, 2, 4])], [1, 2.5, 2.5, 4]);
});

test("a 90% test for a 1 in 100 illness is wrong 11 times in 12", () => {
  const f = flag(1000, 0.01, 0.9, 0.9);
  assert.deepEqual([f.ill, f.found, f.falseAlarm], [10, 9, 99]);
  near(f.chance, 0.009 / (0.009 + 0.099), 1e-12);
});

test("seven damaged flights hide the cold, all twenty-three show it", () => {
  assert.equal(FLIGHTS.length, 23);
  assert.equal(FLIGHTS.filter((f) => f[1] > 0).length, 7);
  assert.ok(FLIGHTS.filter((f) => f[1] === 0).every((f) => f[0] >= 66));
  assert.ok(colderIsWorse(fitRings(FLIGHTS.filter((f) => f[1] > 0))) < 0.8);
  const all = fitRings(FLIGHTS);
  assert.ok(colderIsWorse(all) > 0.98);
  assert.ok(atTemp(all, 31).any > 0.95 && atTemp(all, 80).any < 0.2);
});

test("searching and missing moves belief but never loses it", () => {
  const m = sea(20, 12, [{ x: 4, y: 4, sd: 2, weight: 0.6 }, { x: 14, y: 8, sd: 2, weight: 0.4 }]);
  const sum = (p: Float64Array): number => p.reduce((a, b) => a + b, 0);
  near(sum(m.p), 1, 1e-12);
  const cells = patrol(m, 4, 4, 2);
  const after = lookedAndMissed(m, cells, 0.8);
  near(sum(after.p), 1, 1e-12);
  // By hand: P(here | missed) = 0.2·p / (1 − 0.8·p)
  const p = chance(m, cells, 1);
  near(chance(after, cells, 1), (0.2 * p) / (1 - 0.8 * p), 1e-12);
  const best = bestPatrol(m, 2, 0.8);
  assert.ok(best.x < 8);
  let map = m;
  for (let i = 0; i < 6; i++) map = lookedAndMissed(map, cells, 0.8);
  assert.ok(bestPatrol(map, 2, 0.8).x > 8, "after enough misses, the other story wins");
});

test("following the thickest birds finds the plane sooner than searching at random", () => {
  const r = new Rng(12);
  const run = (smart: boolean): number => {
    let total = 0;
    for (let k = 0; k < 60; k++) {
      let m = sea(16, 10, [{ x: 4, y: 4, sd: 1.7, weight: 0.5 }, { x: 12, y: 6, sd: 1.7, weight: 0.5 }]);
      const wreck = r.weighted(m.p);
      let n = 0;
      for (; n < 200; n++) {
        const at = smart ? bestPatrol(m, 1.6, 0.8) : { x: r.int(16), y: r.int(10) };
        const cells = patrol(m, at.x, at.y, 1.6);
        if (cells.includes(wreck) && r.bool(0.8)) break;
        m = lookedAndMissed(m, cells, 0.8);
      }
      total += n + 1;
    }
    return total / 60;
  };
  assert.ok(run(true) * 1.8 < run(false));
});

test("marking schemes: a blind guess gains in NEET and breaks even in CAT and UPSC", () => {
  const [neet, cat, upsc] = SCHEMES;
  near(100 * worth(neet, 1 / 4), 25);
  near(worth(cat, 1 / 4), 0);
  near(worth(upsc, 1 / 4), 0);
  near(breakEven(neet), 0.2);
});
