import { fitLogistic, linear, drawWeights, type Fit } from "./glm.ts";
import { Rng, expit, sortedQuantile } from "./num.ts";

/**
 * Space Shuttle flights before 28 January 1986: launch temperature in °F, and how many of the six O-rings were damaged.
 * Dalal, Fowlkes and Hoadley (1989), "Risk Analysis of the Space Shuttle: Pre-Challenger Prediction of Failure".
 */
export const FLIGHTS: [temp: number, damaged: number][] = [
  [66, 0], [70, 1], [69, 0], [68, 0], [67, 0], [72, 0], [73, 0], [70, 0], [57, 1], [63, 1], [70, 1], [78, 0],
  [67, 0], [53, 3], [67, 0], [75, 0], [70, 0], [81, 0], [76, 0], [79, 0], [75, 2], [76, 0], [58, 1],
];
export const LAUNCH = 31;
export const RINGS = 6;

const x = (t: number): number => (t - 65) / 10;

/** Chance that one ring is damaged, as a function of temperature, from whichever flights are on the table. */
export function fitRings(flights: [number, number][]): Fit {
  const n = flights.length;
  const X = new Float64Array(n * 2);
  const y = new Float64Array(n);
  const weight = new Float64Array(n).fill(RINGS);
  flights.forEach(([t, d], i) => {
    X[i * 2] = 1;
    X[i * 2 + 1] = x(t);
    y[i] = d / RINGS;
  });
  // Weak priors: a ring is usually fine, and temperature could matter either way.
  return fitLogistic({ n, p: 2, x: X, y, weight, priorMean: Float64Array.from([-2, 0]), priorPrec: Float64Array.from([1 / 9, 0, 0, 1 / 4]) });
}

export interface AtTemp {
  /** Chance that at least one of the six rings is damaged. */
  any: number;
  lo: number;
  hi: number;
  /** Expected number of damaged rings. */
  rings: number;
}
export function atTemp(f: Fit, t: number, draws = 800): AtTemp {
  const rng = new Rng(3);
  const w = new Float64Array(2);
  const v = new Float64Array(draws);
  let any = 0;
  let rings = 0;
  for (let i = 0; i < draws; i++) {
    drawWeights(f, rng, w);
    const p = expit(w[0] + w[1] * x(t));
    v[i] = 1 - (1 - p) ** RINGS;
    any += v[i] / draws;
    rings += (RINGS * p) / draws;
  }
  v.sort();
  return { any, lo: sortedQuantile(v, 0.1), hi: sortedQuantile(v, 0.9), rings };
}
/** How sure the flights are that colder is worse. */
export function colderIsWorse(f: Fit): number {
  const { mean, var: v } = linear(f, [0, 1]);
  return expit((-mean / Math.sqrt(v)) * 1.7);
}
