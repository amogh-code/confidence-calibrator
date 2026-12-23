import { backSolve, cholInverse, cholSolve, cholesky, expit, log1pexp, logDetChol, type Rng } from "./num.ts";

/**
 * Bayesian logistic regression with a Gaussian prior, solved by Laplace approximation.
 *
 *   y_i ~ Bernoulli(expit(offset_i + x_iᵀ w)),   w ~ Normal(m0, P0⁻¹)
 *
 * Everything the calibrator learns about a person goes through this one function: the calibration curve,
 * the topic differences, the change over time and the Shadow's cues are all columns of X.
 */
export interface Problem {
  n: number;
  p: number;
  /** n × p design matrix, row-major. */
  x: Float64Array;
  /** 1 when the answer was right, 0 when it was wrong. Fractions are allowed for grouped data. */
  y: Float64Array;
  offset?: Float64Array;
  /** How many answers each row stands for (default 1). */
  weight?: Float64Array;
  priorMean: Float64Array;
  /** p × p prior precision, row-major. */
  priorPrec: Float64Array;
}

export interface Fit {
  p: number;
  mean: Float64Array;
  cov: Float64Array;
  /** Cholesky factor of the posterior precision. */
  chol: Float64Array;
  /** Laplace approximation to the log marginal likelihood. */
  logEvidence: number;
  iterations: number;
}

function logPosterior(q: Problem, w: Float64Array): number {
  const { n, p, x, y, offset, weight, priorMean, priorPrec } = q;
  let l = 0;
  for (let i = 0; i < n; i++) {
    let e = offset ? offset[i] : 0;
    const r = i * p;
    for (let j = 0; j < p; j++) e += x[r + j] * w[j];
    l += (weight ? weight[i] : 1) * (y[i] * e - log1pexp(e));
  }
  for (let i = 0; i < p; i++) {
    let s = 0;
    for (let j = 0; j < p; j++) s += priorPrec[i * p + j] * (w[j] - priorMean[j]);
    l -= 0.5 * s * (w[i] - priorMean[i]);
  }
  return l;
}

export function fitLogistic(q: Problem, start?: Float64Array): Fit {
  const { n, p, x, y, offset, weight, priorMean, priorPrec } = q;
  let w = start ? Float64Array.from(start) : Float64Array.from(priorMean);
  let lp = logPosterior(q, w);
  let chol: Float64Array = new Float64Array(p * p);
  let it = 0;
  const h = new Float64Array(p * p);
  const g = new Float64Array(p);
  for (; it < 60; it++) {
    h.set(priorPrec);
    for (let i = 0; i < p; i++) {
      let s = 0;
      for (let j = 0; j < p; j++) s += priorPrec[i * p + j] * (w[j] - priorMean[j]);
      g[i] = -s;
    }
    for (let i = 0; i < n; i++) {
      const r = i * p;
      let e = offset ? offset[i] : 0;
      for (let j = 0; j < p; j++) e += x[r + j] * w[j];
      const mu = expit(e);
      const k = weight ? weight[i] : 1;
      const res = k * (y[i] - mu);
      const v = k * mu * (1 - mu);
      for (let a = 0; a < p; a++) {
        const xa = x[r + a];
        if (xa === 0) continue;
        g[a] += res * xa;
        const vxa = v * xa;
        const ha = a * p;
        for (let b = 0; b <= a; b++) h[ha + b] += vxa * x[r + b];
      }
    }
    for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) h[b * p + a] = h[a * p + b];
    chol = cholesky(h, p);
    const step = cholSolve(chol, p, Float64Array.from(g));
    let dec = 0;
    for (let j = 0; j < p; j++) dec += g[j] * step[j];
    if (dec < 1e-10) break;
    // Newton with halving: the log posterior is concave, so this always reaches the peak.
    let t = 1;
    for (let k = 0; k < 40; k++) {
      const cand = new Float64Array(p);
      for (let j = 0; j < p; j++) cand[j] = w[j] + t * step[j];
      const l2 = logPosterior(q, cand);
      if (l2 >= lp - 1e-12) {
        w = cand;
        lp = l2;
        break;
      }
      t /= 2;
    }
  }
  const priorChol = cholesky(priorPrec, p);
  return {
    p,
    mean: w,
    cov: cholInverse(chol, p),
    chol,
    logEvidence: lp + 0.5 * logDetChol(priorChol, p) - 0.5 * logDetChol(chol, p),
    iterations: it,
  };
}

/** One draw from the Gaussian posterior: w = mean + L⁻ᵀ z, where L Lᵀ is the posterior precision. */
export function drawWeights(f: Fit, rng: Rng, out = new Float64Array(f.p)): Float64Array {
  for (let j = 0; j < f.p; j++) out[j] = rng.normal();
  backSolve(f.chol, f.p, out);
  for (let j = 0; j < f.p; j++) out[j] += f.mean[j];
  return out;
}

/** Mean and variance of xᵀw under the posterior. */
export function linear(f: Fit, x: ArrayLike<number>): { mean: number; var: number } {
  const p = f.p;
  let m = 0;
  let v = 0;
  for (let i = 0; i < p; i++) {
    const xi = x[i];
    if (xi === 0) continue;
    m += xi * f.mean[i];
    let s = 0;
    for (let j = 0; j < p; j++) s += f.cov[i * p + j] * x[j];
    v += xi * s;
  }
  return { mean: m, var: v };
}

/** Average of expit over a Normal(m, v), by the probit approximation (error under 0.003). */
export const expitNormal = (m: number, v: number): number => expit(m / Math.sqrt(1 + (Math.PI * v) / 8));

/** Precision matrix with independent blocks, from a list of standard deviations. */
export function diagPrecision(sds: number[]): Float64Array {
  const p = sds.length;
  const a = new Float64Array(p * p);
  for (let i = 0; i < p; i++) a[i * p + i] = 1 / (sds[i] * sds[i]);
  return a;
}
