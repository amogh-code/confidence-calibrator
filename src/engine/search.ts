/**
 * Searching for something lost, by Bayes' rule.
 *
 * The map is a grid of chances that add up to 1. Looking in a square and finding nothing does not prove it is empty:
 * you would have missed it with chance 1 − see. So that square keeps some of its chance, and every other square gains.
 */
export interface Sea {
  w: number;
  h: number;
  p: Float64Array;
}

export interface Clue {
  x: number;
  y: number;
  /** Spread of this clue, in squares. */
  sd: number;
  weight: number;
}

/** A mixture of round clouds, one for each story about where it could have gone down. */
export function sea(w: number, h: number, clues: Clue[], land?: (x: number, y: number) => boolean): Sea {
  const p = new Float64Array(w * h);
  for (const c of clues) {
    const q = new Float64Array(w * h);
    let s = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (land?.(x, y)) continue;
        const d = ((x - c.x) ** 2 + (y - c.y) ** 2) / (2 * c.sd * c.sd);
        s += q[y * w + x] = Math.exp(-d);
      }
    for (let i = 0; i < p.length; i++) p[i] += (c.weight * q[i]) / s;
  }
  return norm({ w, h, p });
}

function norm(m: Sea): Sea {
  let s = 0;
  for (const v of m.p) s += v;
  for (let i = 0; i < m.p.length; i++) m.p[i] /= s;
  return m;
}

/** The squares seen from a patrol centred on (x, y). */
export function patrol(m: Sea, x: number, y: number, r: number): number[] {
  const out: number[] = [];
  for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) if ((i - x) ** 2 + (j - y) ** 2 <= r * r + 1e-9) out.push(j * m.w + i);
  return out;
}

/** Chance that this patrol finds it. */
export const chance = (m: Sea, cells: number[], see: number): number => see * cells.reduce((s, i) => s + m.p[i], 0);

/** The map after a patrol that found nothing. */
export function lookedAndMissed(m: Sea, cells: number[], see: number): Sea {
  const p = Float64Array.from(m.p);
  for (const i of cells) p[i] *= 1 - see;
  return norm({ w: m.w, h: m.h, p });
}

/** The patrol most likely to find it. */
export function bestPatrol(m: Sea, r: number, see: number): { x: number; y: number; p: number } {
  let best = { x: 0, y: 0, p: -1 };
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      const p = chance(m, patrol(m, x, y, r), see);
      if (p > best.p + 1e-12) best = { x, y, p };
    }
  return best;
}
