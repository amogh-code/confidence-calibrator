/**
 * Fits the starting point of the calibration curve to real people:
 *   logit P(right) = a_s + b_s · logit(c),   (a_s, b_s) ~ Normal(mean, covariance)
 * by EM with a Laplace step for each person. Run: node --experimental-strip-types tools/validate/prior.ts
 */
import { fitLogistic } from "../../src/engine/glm.ts";
import { clamp, cholInverse, cholesky, logit } from "../../src/engine/num.ts";
import { people, type Task, type Trial } from "./people.ts";

export interface Hyper {
  a: number;
  b: number;
  cov: [number, number, number];
}

export function fitPrior(sets: Trial[][], iters = 60): Hyper {
  let mu = [0, 0.6];
  let S = [0.2, 0, 0.1];
  for (let it = 0; it < iters; it++) {
    const P = cholInverse(cholesky(Float64Array.from([S[0], S[1], S[1], S[2]]), 2), 2);
    const m = [0, 0];
    const ex: [number, number, Float64Array][] = [];
    for (const t of sets) {
      const X = new Float64Array(t.length * 2);
      const y = new Float64Array(t.length);
      t.forEach((q, i) => {
        X[2 * i] = 1;
        X[2 * i + 1] = logit(clamp(q.c, 0.5, 0.99));
        y[i] = q.right ? 1 : 0;
      });
      const f = fitLogistic({ n: t.length, p: 2, x: X, y, priorMean: Float64Array.from(mu), priorPrec: P });
      m[0] += f.mean[0];
      m[1] += f.mean[1];
      ex.push([f.mean[0], f.mean[1], f.cov]);
    }
    mu = [m[0] / sets.length, m[1] / sets.length];
    S = [0, 0, 0];
    for (const [a, b, c] of ex) {
      S[0] += (a - mu[0]) ** 2 + c[0];
      S[1] += (a - mu[0]) * (b - mu[1]) + c[1];
      S[2] += (b - mu[1]) ** 2 + c[3];
    }
    S = S.map((v) => v / sets.length);
  }
  return { a: mu[0], b: mu[1], cov: S as [number, number, number] };
}

if (process.argv[1]?.endsWith("prior.ts")) {
  const P = [...people().values()];
  for (const t of ["knowledge", "memory", "vision", "reasoning"] as Task[]) {
    const h = fitPrior(P.map((p) => p[t]));
    const f = (v: number) => v.toFixed(3);
    console.log(`${t.padEnd(10)} a=${f(h.a)} b=${f(h.b)}  sd(a)=${f(Math.sqrt(h.cov[0]))} sd(b)=${f(Math.sqrt(h.cov[2]))} corr=${f(h.cov[1] / Math.sqrt(h.cov[0] * h.cov[2]))}  cov=[${h.cov.map(f).join(", ")}]`);
  }
}
