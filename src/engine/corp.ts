import { Rng, sortedQuantile } from "./num.ts";

/** Pool-adjacent-violators: the closest non-decreasing sequence to `y`, in weighted least squares. */
export function pav(y: ArrayLike<number>, w?: ArrayLike<number>): Float64Array {
  const n = y.length;
  const v = new Float64Array(n);
  const wt = new Float64Array(n);
  const len = new Int32Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    v[k] = y[i];
    wt[k] = w ? w[i] : 1;
    len[k] = 1;
    while (k > 0 && v[k - 1] >= v[k]) {
      const t = wt[k - 1] + wt[k];
      v[k - 1] = t > 0 ? (v[k - 1] * wt[k - 1] + v[k] * wt[k]) / t : (v[k - 1] + v[k]) / 2;
      wt[k - 1] = t;
      len[k - 1] += len[k];
      k--;
    }
    k++;
  }
  const out = new Float64Array(n);
  for (let b = 0, i = 0; b < k; b++) for (let j = 0; j < len[b]; j++) out[i++] = v[b];
  return out;
}

export interface Corp {
  /** Distinct stated values, ascending, with the recalibrated value and count of each. */
  x: number[];
  y: number[];
  n: number[];
  /** Brier score = mcb − dsc + unc (Dimitriadis, Gneiting and Jordan 2021). */
  brier: number;
  mcb: number;
  dsc: number;
  unc: number;
}

/** CORP reliability curve and exact score split. */
export function corp(p: ArrayLike<number>, right: ArrayLike<number>): Corp {
  const m = new Map<number, [number, number]>();
  let ones = 0;
  let bs = 0;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const r = right[i] ? 1 : 0;
    const c = m.get(p[i]) ?? [0, 0];
    c[0] += r;
    c[1]++;
    m.set(p[i], c);
    ones += r;
    bs += (p[i] - r) ** 2;
  }
  const xs = [...m.keys()].sort((a, b) => a - b);
  const cnt = xs.map((x) => m.get(x)![1]);
  const rate = xs.map((x) => m.get(x)![0] / m.get(x)![1]);
  const fit = pav(rate, cnt);
  const base = ones / n;
  let sc = 0;
  for (let i = 0; i < xs.length; i++) {
    const k = m.get(xs[i])![0];
    sc += k * (1 - fit[i]) ** 2 + (cnt[i] - k) * fit[i] ** 2;
  }
  bs /= n;
  sc /= n;
  const unc = base * (1 - base);
  return { x: xs, y: [...fit], n: cnt, brier: bs, mcb: bs - sc, dsc: unc - sc, unc };
}

/** Where a perfectly calibrated person's CORP curve would fall by luck alone, at each stated value. */
export function consistencyBand(p: number[], level = 0.9, draws = 400, seed = 1): { x: number[]; lo: number[]; hi: number[] } {
  const rng = new Rng(seed);
  const xs = [...new Set(p)].sort((a, b) => a - b);
  const runs = xs.map(() => new Float64Array(draws));
  for (let d = 0; d < draws; d++) {
    const c = corp(p, p.map((q) => (rng.next() < q ? 1 : 0)));
    for (let i = 0; i < xs.length; i++) runs[i][d] = c.y[i];
  }
  const a = (1 - level) / 2;
  for (const r of runs) r.sort();
  return { x: xs, lo: runs.map((r) => sortedQuantile(r, a)), hi: runs.map((r) => sortedQuantile(r, 1 - a)) };
}

/**
 * Knowing when you know. Takes one answer you got right and one you got wrong: how often were you surer of the right one?
 * 0.5 means your confidence carries no information, 1 means it never misleads you. (Type 2 AUROC.)
 * The interval comes from a Bayesian bootstrap.
 */
export function knowingWhen(conf: ArrayLike<number>, right: ArrayLike<number>, draws = 400, seed = 7): { value: number; lo: number; hi: number } {
  const good: number[] = [];
  const bad: number[] = [];
  for (let i = 0; i < conf.length; i++) (right[i] ? good : bad).push(conf[i]);
  if (!good.length || !bad.length) return { value: NaN, lo: 0, hi: 1 };
  const xs = [...new Set([...good, ...bad])].sort((a, b) => a - b);
  const idx = new Map(xs.map((x, i) => [x, i]));
  const gi = good.map((x) => idx.get(x)!);
  const bi = bad.map((x) => idx.get(x)!);
  const auc = (wg: ArrayLike<number> | null, wb: ArrayLike<number> | null): number => {
    const g = new Float64Array(xs.length);
    const b = new Float64Array(xs.length);
    let tg = 0;
    let tb = 0;
    gi.forEach((k, i) => ((g[k] += wg ? wg[i] : 1), (tg += wg ? wg[i] : 1)));
    bi.forEach((k, i) => ((b[k] += wb ? wb[i] : 1), (tb += wb ? wb[i] : 1)));
    let below = 0;
    let s = 0;
    for (let k = 0; k < xs.length; k++) {
      s += g[k] * (below + b[k] / 2);
      below += b[k];
    }
    return s / (tg * tb);
  };
  const rng = new Rng(seed);
  const out = new Float64Array(draws);
  for (let d = 0; d < draws; d++) out[d] = auc(gi.map(() => rng.gamma(1)), bi.map(() => rng.gamma(1)));
  out.sort();
  return { value: auc(null, null), lo: sortedQuantile(out, 0.05), hi: sortedQuantile(out, 0.95) };
}
