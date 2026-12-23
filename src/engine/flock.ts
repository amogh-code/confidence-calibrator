import { clamp } from "./num.ts";
import { DUEL_PRIOR, fitCurve, type CurvePrior } from "./curve.ts";

/**
 * The flock is the log score made of birds.
 *
 * At every fork you send a share p of the flock down the road you believe. If it is the right road those birds double,
 * and the rest are lost: flock' = flock · 2p, or flock · 2(1 − p) if you were wrong. Half and half changes nothing.
 * This is a bet at fair odds, so the split that makes a flock grow fastest is your honest chance of being right (Kelly 1956).
 */
export const START = 1000;
/** One bird in a thousand always strays, so no single answer can end the journey. */
export const STRAY = 0.001;

export const share = (p: number): number => clamp(p, STRAY, 1 - STRAY);
/** What a fork multiplies the flock by. p is the share sent down the chosen road. */
export const factor = (p: number, right: boolean): number => 2 * (right ? share(p) : 1 - share(p));

export function fly(p: number[], right: boolean[], start = START): number[] {
  const out = [start];
  for (let i = 0; i < p.length; i++) out.push(out[i] * factor(p[i], right[i]));
  return out;
}

/** Growth per fork, in doublings, when a road that is right with chance `truth` gets a share `split`. */
export function growth(split: number, truth: number): number {
  const s = share(split);
  return truth * Math.log2(2 * s) + (1 - truth) * Math.log2(2 * (1 - s));
}
/** Entropy in bits: how much of a perfect doubling your doubt costs. growth(p, p) = 1 − entropy(p). */
export const entropy = (p: number): number => (p <= 0 || p >= 1 ? 0 : -p * Math.log2(p) - (1 - p) * Math.log2(1 - p));
/** Kullback–Leibler divergence in bits: what a dishonest split costs. growth(s, p) = 1 − entropy(p) − kl(p, s). */
export const kl = (p: number, s: number): number =>
  (p > 0 ? p * Math.log2(p / share(s)) : 0) + (p < 1 ? (1 - p) * Math.log2((1 - p) / (1 - share(s))) : 0);

export interface Honest {
  /** What each fork's split would have been. */
  p: number[];
  flock: number[];
}

/**
 * The same answers, honestly split. Fork by fork, the engine reads your curve from every *other* fork and
 * uses it to translate how sure you said you were. It never sees the fork it is splitting.
 */
export function honestFlight(c: number[], right: boolean[], prior: CurvePrior = DUEL_PRIOR, folds = 10): Honest {
  const n = c.length;
  const k = Math.min(folds, n);
  const p = new Array<number>(n);
  for (let f = 0; f < k; f++) {
    const keep = c.map((_, i) => i).filter((i) => i % k !== f);
    const curve = fitCurve({ c: keep.map((i) => c[i]), right: keep.map((i) => right[i]) }, prior, { draws: 1 });
    for (let i = f; i < n; i += k) p[i] = curve.predict(c[i]);
  }
  return { p, flock: fly(p, right) };
}
