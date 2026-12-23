import { pav } from "./corp.ts";
import { drawWeights, fitLogistic, linear, expitNormal, type Fit } from "./glm.ts";
import { Rng, cholesky, cholInverse, clamp, expit, logit, sortedQuantile } from "./num.ts";
import { expectedPoints } from "./score.ts";

/**
 * The calibration curve: when you say c, how often are you right?
 *
 *   logit P(right) = a + b·x + bend(x) + topic + drift(time)·x/2,     x = logit(c)
 *
 * a and b start from how real people behave (see tools/validate/prior.ts) and move towards you as you answer.
 * `bend` is a small smooth Gaussian process, so the curve can flatten where a straight line in log-odds cannot.
 * `topic` lets one subject be worse than another without fooling the rest. `drift` lets you improve.
 * How strong the last three may be is not fixed: a grid of strengths is weighed by how well each explains the answers.
 */
export interface CurveInput {
  /** Stated confidence in the chosen answer, between the guess rate and 0.99. */
  c: number[];
  right: boolean[];
  /** Topic index for each answer, 0-based. Leave out if there is only one. */
  topic?: number[];
  topics?: number;
}

export interface CurvePrior {
  a: number;
  b: number;
  /** Covariance of (a, b) between people: [var a, cov, var b]. */
  cov: [number, number, number];
  /** Lowest sensible confidence: 0.5 for two options, 0.25 for four. */
  guess: number;
}

export interface Band {
  mean: number;
  lo: number;
  hi: number;
}

export interface TopicReadout {
  topic: number;
  n: number;
  said: number;
  right: number;
  /** Said minus true, for this topic, after sharing strength with the others. */
  over: Band;
  pOver: number;
}

export interface Curve {
  n: number;
  /** Grid of stated confidences, in steps of one percentage point. */
  grid: number[];
  curve: Band[];
  /** Typical person, for comparison. */
  typical: number[];
  /** Posterior draws of the whole curve, one row per draw. */
  draws: Float64Array[];
  /** Average of (said − truly right) over the confidences you actually use. Positive is overconfident. */
  over: Band;
  pOver: number;
  /** Points per question that miscalibration costs you. */
  cost: Band;
  /** 0 = still the typical person, 1 = entirely your own answers. */
  share: number;
  topics: TopicReadout[];
  /** Chance that your pick is right when you say c, in a topic if given. */
  predict: (c: number, topic?: number) => number;
}

/**
 * Fitted by tools/validate/prior.ts to 181 people answering general-knowledge questions (Mazancieux et al. 2020).
 * Their spread is widened by half again, because you are not one of them and these are not their questions.
 */
export const DUEL_PRIOR: CurvePrior = { a: 0.03, b: 0.56, cov: [0.099, 0.0135, 0.043], guess: 0.5 };
export const EXAM_PRIOR: CurvePrior = { a: 0.05, b: 0.6, cov: [0.25, 0, 0.12], guess: 0.25 };
export const LIFE_PRIOR: CurvePrior = { a: 0.05, b: 0.7, cov: [0.25, 0, 0.16], guess: 0.5 };

export const TOP = 0.99;
const KNOTS = 7;
const LENGTH = 1.2;

/** Smooth bend functions: the first KNOTS directions of a squared-exponential Gaussian process, scaled to unit variance. */
function bendBasis(guess: number): (x: number) => Float64Array {
  const lo = logit(guess);
  const hi = logit(TOP);
  const z = Array.from({ length: KNOTS }, (_, i) => lo + ((hi - lo) * i) / (KNOTS - 1));
  const k = (a: number, b: number): number => Math.exp(-((a - b) ** 2) / (2 * LENGTH * LENGTH));
  const kzz = new Float64Array(KNOTS * KNOTS);
  for (let i = 0; i < KNOTS; i++) for (let j = 0; j < KNOTS; j++) kzz[i * KNOTS + j] = k(z[i], z[j]) + (i === j ? 1e-6 : 0);
  const l = cholesky(kzz, KNOTS);
  return (x) => {
    const v = new Float64Array(KNOTS);
    for (let i = 0; i < KNOTS; i++) {
      let s = k(x, z[i]);
      for (let j = 0; j < i; j++) s -= l[i * KNOTS + j] * v[j];
      v[i] = s / l[i * KNOTS + i];
    }
    return v;
  };
}

const HYPER = { bend: [0.05, 0.2, 0.45], topic: [0.06, 0.22, 0.5], drift: [0.03, 0.15, 0.4] };
/** Half-normal prior weight for a strength s with scale k. */
const half = (s: number, k: number): number => -0.5 * (s / k) ** 2;

export interface CurveOptions {
  draws?: number;
  seed?: number;
  /** Width of the reported band (default 0.8). */
  level?: number;
}

export function fitCurve(input: CurveInput, prior: CurvePrior = DUEL_PRIOR, opt: CurveOptions = {}): Curve {
  const { c, right } = input;
  const n = c.length;
  const T = input.topics && input.topics > 1 ? input.topics : 0;
  const S = opt.draws ?? 600;
  const a = (1 - (opt.level ?? 0.8)) / 2;
  const bend = bendBasis(prior.guess);

  // Time is cut into stretches of at least 40 answers. The last stretch is "now".
  const M = Math.min(8, Math.max(0, Math.floor(n / 40) - 1));
  const p = 2 + KNOTS + T + M;
  const cut = (m: number): number => (n * m) / (M + 1);
  const drift = (i: number, m: number): number => -clamp((cut(m + 1.5) - i) / (cut(m + 1.5) - cut(m + 0.5)), 0, 1);

  // Answers with the same confidence, topic and stretch are identical to the model, so they are grouped.
  const cells = new Map<string, { row: Float64Array; k: number; w: number }>();
  const cached = new Map<number, Float64Array>();
  for (let i = 0; i < n; i++) {
    const ci = clamp(Math.round(c[i] * 200) / 200, prior.guess, TOP);
    const bin = M ? Math.floor((i * (M + 1) * 4) / n) : 0;
    const key = `${ci}|${T ? input.topic![i] : 0}|${bin}`;
    let cell = cells.get(key);
    if (!cell) {
      const row = new Float64Array(p);
      const x = logit(ci);
      row[0] = 1;
      row[1] = x;
      let b = cached.get(ci);
      if (!b) cached.set(ci, (b = bend(x)));
      row.set(b, 2);
      if (T) row[2 + KNOTS + input.topic![i]] = 1;
      const mid = ((bin + 0.5) * n) / ((M + 1) * 4);
      for (let m = 0; m < M; m++) row[2 + KNOTS + T + m] = (drift(mid, m) * x) / 2;
      cells.set(key, (cell = { row, k: 0, w: 0 }));
    }
    cell.w++;
    if (right[i]) cell.k++;
  }
  const rows = [...cells.values()];
  const X = new Float64Array(rows.length * p);
  const y = new Float64Array(rows.length);
  const w = new Float64Array(rows.length);
  rows.forEach((r, i) => {
    X.set(r.row, i * p);
    y[i] = r.k / r.w;
    w[i] = r.w;
  });

  const [va, cab, vb] = prior.cov;
  const det = va * vb - cab * cab;
  const priorMean = new Float64Array(p);
  priorMean[0] = prior.a;
  priorMean[1] = prior.b;
  const fits: { f: Fit; lw: number }[] = [];
  let start: Float64Array | undefined;
  for (const sb of HYPER.bend)
    for (const st of T ? HYPER.topic : [0.1])
      for (const sd of M ? HYPER.drift : [0.1]) {
        const P = new Float64Array(p * p);
        P[0] = vb / det;
        P[1] = P[p] = -cab / det;
        P[p + 1] = va / det;
        for (let j = 0; j < KNOTS; j++) P[(2 + j) * (p + 1)] = 1 / (sb * sb);
        for (let j = 0; j < T; j++) P[(2 + KNOTS + j) * (p + 1)] = 1 / (st * st);
        for (let j = 0; j < M; j++) P[(2 + KNOTS + T + j) * (p + 1)] = 1 / (sd * sd);
        const f = fitLogistic({ n: rows.length, p, x: X, y, weight: w, priorMean, priorPrec: P }, start);
        start = f.mean;
        fits.push({ f, lw: f.logEvidence + half(sb, 0.25) + (T ? half(st, 0.3) : 0) + (M ? half(sd, 0.2) : 0) });
      }
  const top = Math.max(...fits.map((q) => q.lw));
  const wt = fits.map((q) => Math.exp(q.lw - top));
  const tot = wt.reduce((s, v) => s + v, 0);

  // ---- read the posterior off as whole curves ----
  const g0 = Math.round(prior.guess * 100);
  const grid = Array.from({ length: 100 - g0 }, (_, i) => (g0 + i) / 100);
  const G = grid.length;
  const xs = grid.map(logit);
  const bg = xs.map(bend);
  // How often you use each confidence: your recent answers, lightly smoothed.
  const use = new Float64Array(G).fill(0.15 / G);
  const recent = Math.max(0, n - 200);
  for (let i = recent; i < n; i++) use[clamp(Math.round(clamp(c[i], prior.guess, TOP) * 100) - g0, 0, G - 1)] += 0.85 / (n - recent);
  const useSum = use.reduce((s, v) => s + v, 0);
  for (let i = 0; i < G; i++) use[i] /= useSum;

  const count = new Array<number>(T || 1).fill(0);
  const saidSum = new Array<number>(T || 1).fill(0);
  const rightSum = new Array<number>(T || 1).fill(0);
  const tUse = Array.from({ length: T || 1 }, () => new Float64Array(G).fill(0.5 / G));
  for (let i = 0; i < n; i++) {
    const t = T ? input.topic![i] : 0;
    count[t]++;
    saidSum[t] += c[i];
    rightSum[t] += right[i] ? 1 : 0;
    tUse[t][clamp(Math.round(clamp(c[i], prior.guess, TOP) * 100) - g0, 0, G - 1)] += 1;
  }
  const active = count.map((k, t) => ({ k, t })).filter((q) => q.k > 0).map((q) => q.t);

  const rng = new Rng(opt.seed ?? 11);
  const draws: Float64Array[] = [];
  const over = new Float64Array(S);
  const cost = new Float64Array(S);
  const tOver = active.map(() => new Float64Array(S));
  const W = new Float64Array(p);
  for (let s = 0; s < S; s++) {
    const f = fits[rng.weighted(wt)].f;
    drawWeights(f, rng, W);
    const raw = new Float64Array(G);
    for (let i = 0; i < G; i++) {
      let e = W[0] + W[1] * xs[i];
      for (let k = 0; k < KNOTS; k++) e += W[2 + k] * bg[i][k];
      if (T && active.length) {
        // Every topic counts equally, so asking more questions in a weak one does not drag the whole curve down.
        let q = 0;
        for (const t of active) q += expit(e + W[2 + KNOTS + t]);
        raw[i] = q / active.length;
      } else raw[i] = expit(e);
      if (T)
        for (let ai = 0; ai < active.length; ai++) {
          const t = active[ai];
          tOver[ai][s] += (tUse[t][i] * (grid[i] - expit(e + W[2 + KNOTS + t]))) / (count[t] + 0.5);
        }
    }
    const mono = pav(raw, use); // being surer should never make you less often right
    draws.push(mono);
    let o = 0;
    let k = 0;
    for (let i = 0; i < G; i++) {
      o += use[i] * (grid[i] - mono[i]);
      k += use[i] * (expectedPoints(mono[i], mono[i]) - expectedPoints(grid[i], mono[i]));
    }
    over[s] = o;
    cost[s] = k;
  }
  const band = (v: ArrayLike<number>): Band => {
    const z = Float64Array.from(v).sort();
    let m = 0;
    for (let i = 0; i < z.length; i++) m += z[i];
    return { mean: m / z.length, lo: sortedQuantile(z, a), hi: sortedQuantile(z, 1 - a) };
  };
  const curve = grid.map((_, i) => band(draws.map((d) => d[i])));

  // How far the answers have pulled the curve away from the typical person.
  let post = 0;
  let pri = 0;
  for (let i = 0; i < G; i++) {
    const row = new Float64Array(p);
    row[0] = 1;
    row[1] = xs[i];
    let v = 0;
    fits.forEach((q, j) => (v += (wt[j] / tot) * linear(q.f, row).var));
    post += use[i] * v;
    pri += use[i] * (va + 2 * cab * xs[i] + vb * xs[i] ** 2);
  }

  const best = fits.map((q, j) => ({ f: q.f, w: wt[j] / tot })).filter((q) => q.w > 0.01);
  const predict = (ci: number, topic?: number): number => {
    const x = logit(clamp(ci, prior.guess, TOP));
    const row = new Float64Array(p);
    row[0] = 1;
    row[1] = x;
    row.set(bend(x), 2);
    if (T && topic !== undefined) row[2 + KNOTS + topic] = 1;
    let q = 0;
    let ws = 0;
    for (const b of best) {
      const l = linear(b.f, row);
      q += b.w * expitNormal(l.mean, l.var);
      ws += b.w;
    }
    return q / ws;
  };

  return {
    n,
    grid,
    curve,
    typical: xs.map((x) => expitNormal(prior.a + prior.b * x, va + 2 * cab * x + vb * x * x)),
    draws,
    over: band(over),
    pOver: over.reduce((s, v) => s + (v > 0 ? 1 : 0), 0) / S,
    cost: band(cost),
    share: clamp(1 - post / pri, 0, 1),
    topics: T
      ? active.map((t, ai) => ({
          topic: t,
          n: count[t],
          said: saidSum[t] / count[t],
          right: rightSum[t] / count[t],
          over: band(tOver[ai]),
          pOver: tOver[ai].reduce((s, v) => s + (v > 0 ? 1 : 0), 0) / S,
        }))
      : [],
    predict,
  };
}

/** Which stated confidence means a true chance of `target`? Undefined if you never get there. */
export function saidFor(curve: Curve, target: number): number | undefined {
  const i = curve.curve.findIndex((b) => b.mean >= target);
  return i < 0 ? undefined : curve.grid[i];
}

export interface TrendPoint extends Band {
  /** Number of answers so far. */
  at: number;
}

/**
 * Overconfidence over time: a local-level model on (said − right), smoothed forwards and backwards.
 * The step size is chosen by likelihood, so steady people get a flat line and improvers get a slope.
 */
export function trend(c: number[], right: boolean[], points = 40, level = 0.8): TrendPoint[] {
  const n = c.length;
  if (n < 10) return [];
  const obs = c.map((q, i) => q - (right[i] ? 1 : 0));
  const vr = c.map((q) => Math.max(0.03, q * (1 - q)));
  const run = (w2: number): { ll: number; m: Float64Array; v: Float64Array; pv: Float64Array } => {
    const m = new Float64Array(n);
    const v = new Float64Array(n);
    const pv = new Float64Array(n);
    let mu = 0.05;
    let va = 0.02;
    let ll = 0;
    for (let i = 0; i < n; i++) {
      if (i) va += w2;
      pv[i] = va;
      const s = va + vr[i];
      const e = obs[i] - mu;
      ll -= 0.5 * (Math.log(s) + (e * e) / s);
      const k = va / s;
      mu += k * e;
      va *= 1 - k;
      m[i] = mu;
      v[i] = va;
    }
    return { ll, m, v, pv };
  };
  let bestLl = -Infinity;
  let best = run(1e-7);
  let bw = 1e-7;
  for (const sd of [0.0003, 0.002, 0.005, 0.01, 0.02]) {
    const r = run(sd * sd);
    const l = r.ll - 0.5 * (sd / 0.01) ** 2;
    if (l > bestLl) {
      bestLl = l;
      best = r;
      bw = sd * sd;
    }
  }
  // Rauch-Tung-Striebel smoother
  const sm = Float64Array.from(best.m);
  const sv = Float64Array.from(best.v);
  for (let i = n - 2; i >= 0; i--) {
    const g = best.v[i] / (best.v[i] + bw);
    sm[i] = best.m[i] + g * (sm[i + 1] - best.m[i]);
    sv[i] = best.v[i] + g * g * (sv[i + 1] - best.pv[i + 1]);
  }
  const z = level === 0.8 ? 1.2816 : 1.6449;
  const step = Math.max(1, Math.floor(n / points));
  const out: TrendPoint[] = [];
  for (let i = n - 1; i >= 0; i -= step) {
    const s = Math.sqrt(sv[i]);
    out.unshift({ at: i + 1, mean: sm[i], lo: sm[i] - z * s, hi: sm[i] + z * s });
  }
  return out;
}

/** Inverse of a 2×2 or larger covariance, exported for the validation scripts. */
export const invert = (a: Float64Array, n: number): Float64Array => cholInverse(cholesky(a, n), n);
