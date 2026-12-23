import type { Rng } from "../engine/num.ts";

export type Written = "people" | "km2" | "km" | "m" | "year" | "u" | "gcc" | "lat";
/** name, value (or the low end of a range), daily readers on Wikipedia, high end of the range */
export type Item = [name: string, lo: number, fame: number, hi?: number];
export interface Table {
  id: string;
  topic: string;
  ask: string;
  win: "max" | "min";
  as: Written;
  gap: number;
  items: Item[];
}

export interface Question {
  table: string;
  topic: string;
  ask: string;
  names: [string, string];
  values: [string, string];
  /** Sizes to draw the answer with, 0 to 1. */
  size: [number, number];
  answer: 0 | 1;
  /** The better-known of the two is the wrong answer. */
  trap: boolean;
}

const YEARLIKE = new Set<Written>(["year", "lat"]);
const hi = (i: Item): number => i[3] ?? i[1];

/** Can these two be compared fairly? Never when their ranges touch, or when the gap is within the noise of the source. */
export function fair(t: Table, a: Item, b: Item): boolean {
  const [p, q] = a[1] <= b[1] ? [a, b] : [b, a];
  if (hi(p) >= q[1]) return false;
  return YEARLIKE.has(t.as) ? q[1] - hi(p) >= t.gap : q[1] / hi(p) >= t.gap;
}

const comma = (v: number): string => Math.round(v).toLocaleString("en-US");
export function write(as: Written, i: Item): string {
  const v = i[1];
  const h = i[3];
  const two = (f: (v: number) => string): string => (h === undefined ? f(v) : `${f(v)} to ${f(h)}`);
  switch (as) {
    case "people":
      return v >= 1e9 ? `${(v / 1e9).toFixed(2)} billion` : v >= 1e6 ? `${(v / 1e6).toFixed(v < 1e7 ? 1 : 0)} million` : comma(v);
    case "km2":
      return two((q) => (q >= 1e6 ? `${(q / 1e6).toFixed(2)} million` : comma(q))) + " km²";
    case "km":
      return two(comma) + " km";
    case "m":
      return two(comma) + " m";
    case "u":
      return `${v < 10 ? v.toFixed(1) : Math.round(v)} u`;
    case "gcc":
      return `${v.toFixed(v < 10 ? 2 : 1)} g/cm³`;
    case "lat":
      return `${Math.abs(v).toFixed(1)}° ${v < 0 ? "S" : "N"}`;
    case "year": {
      const y = (q: number): string => (q < 0 ? `${-q} BC` : q < 1000 ? `AD ${q}` : `${q}`);
      return two(y);
    }
  }
}

export function ask(t: Table, a: Item, b: Item): Question {
  const big = a[1] > b[1] ? 0 : 1;
  const answer = (t.win === "max" ? big : 1 - big) as 0 | 1;
  const top = Math.max(hi(a), hi(b));
  const low = Math.min(a[1], b[1]);
  const size = (i: Item): number => (YEARLIKE.has(t.as) ? 0.35 + (0.65 * (i[1] - low)) / Math.max(1, top - low) : Math.max(0.02, i[1] / top));
  const lesser = answer === 0 ? a : b;
  const other = answer === 0 ? b : a;
  return { table: t.id, topic: t.topic, ask: t.ask, names: [a[0], b[0]], values: [write(t.as, a), write(t.as, b)], size: [size(a), size(b)], answer, trap: other[2] > 1.5 * lesser[2] };
}

/** Look a pair up by name. Used for the first flight, which is the same for everyone. */
export function pair(bank: Table[], table: string, left: string, right: string): Question {
  const t = bank.find((q) => q.id === table);
  const a = t?.items.find((i) => i[0] === left);
  const b = t?.items.find((i) => i[0] === right);
  if (!t || !a || !b || !fair(t, a, b)) throw new Error(`no fair pair: ${table} ${left} / ${right}`);
  return ask(t, a, b);
}

/**
 * A flight of n forks. Pairs are close enough in rank to need thought, spread over topics, and never repeat a name.
 * About a third are traps, where the famous one is the wrong one. That share is what random pairs give anyway.
 */
export function flight(bank: Table[], n: number, rng: Rng, used: Set<string> = new Set()): Question[] {
  const out: Question[] = [];
  const topics = [...new Set(bank.map((t) => t.topic))];
  let order: string[] = [];
  for (let guard = 0; out.length < n && guard < n * 400; guard++) {
    if (!order.length) order = rng.shuffle([...topics]);
    const topic = order[order.length - 1];
    const t = rng.pick(bank.filter((q) => q.topic === topic));
    const i = rng.int(t.items.length);
    // Mostly neighbours in the ranking, sometimes far apart, so easy ones turn up too.
    const reach = 1 + Math.floor(t.items.length * (rng.bool(0.75) ? 0.28 : 0.7) * rng.next());
    const j = i + (rng.bool(0.5) ? reach : -reach);
    if (j < 0 || j >= t.items.length) continue;
    const a = t.items[i];
    const b = t.items[j];
    if (Math.min(a[2], b[2]) < 250 && rng.bool(0.6)) continue; // go easy on the obscure
    if (used.has(`${t.id}:${a[0]}`) || used.has(`${t.id}:${b[0]}`) || !fair(t, a, b)) continue;
    used.add(`${t.id}:${a[0]}`).add(`${t.id}:${b[0]}`);
    out.push(ask(t, a, b));
    order.pop();
  }
  return out;
}
