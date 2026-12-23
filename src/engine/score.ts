import { clamp } from "./num.ts";

/**
 * Points for one two-way question.
 *
 *   right:  100 · (1 − 4(1 − p)²)      wrong:  100 · (1 − 4p²)
 *
 * This is the Brier score, stretched so that saying 50% is always worth exactly 0 and being right at 100% is worth 100.
 * It is strictly proper: over many questions you earn the most by saying what you really believe, and nothing else.
 */
export const points = (p: number, right: boolean): number => 100 * (1 - 4 * (right ? (1 - p) ** 2 : p * p));

export const brier = (p: number, right: boolean): number => (right ? (1 - p) ** 2 : p * p);

/** Log loss in nats, with p kept away from 0 and 1. */
export const logLoss = (p: number, right: boolean): number => -Math.log(clamp(right ? p : 1 - p, 1e-6, 1));

/** Expected points when you say `said` and the true chance is `truth`. */
export const expectedPoints = (said: number, truth: number): number => truth * points(said, true) + (1 - truth) * points(said, false);

/** Winkler interval score: the width of the range, plus a penalty when the truth falls outside it. Lower is better. */
export function winkler(lo: number, hi: number, truth: number, level: number): number {
  const a = 1 - level;
  return hi - lo + (truth < lo ? (2 / a) * (lo - truth) : 0) + (truth > hi ? (2 / a) * (truth - hi) : 0);
}

/**
 * Points for a range. 100 is a perfect pinpoint, 0 is what you get for a range that covers everything a person who
 * knows nothing would cover. The reference depends on the question only, so honest ranges still win on average.
 */
export function rangePoints(lo: number, hi: number, truth: number, level: number, knowNothingWidth: number): number {
  return Math.max(-300, 100 * (1 - winkler(lo, hi, truth, level) / knowNothingWidth));
}
