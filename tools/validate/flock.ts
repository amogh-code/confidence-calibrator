// What would 181 real people have brought home? Their real answers, flown as flocks of 1,000.
import { fly, honestFlight } from "../../src/engine/flock.ts";
import { quantile, Rng } from "../../src/engine/num.ts";
import { people } from "./people.ts";
const N = +(process.argv[2] ?? 10);
for (const task of ["knowledge", "vision"] as const) {
  const raw: number[] = [], honest: number[] = []; let better = 0, k = 0;
  const rng = new Rng(5);
  for (const p of people().values()) {
    const t = rng.shuffle([...p[task]]).slice(0, N);
    const c = t.map((q) => q.c), r = t.map((q) => q.right);
    const a = fly(c, r).at(-1)!, b = honestFlight(c, r).flock.at(-1)!;
    raw.push(a); honest.push(b); if (b > a) better++; k++;
  }
  const q = (v: number[]) => [0.1, 0.25, 0.5, 0.75, 0.9].map((z) => Math.round(quantile(v, z)));
  console.log(task, N, "forks, raw", q(raw), "honest", q(honest), "honest better in", (100 * better / k).toFixed(0) + "%");
}
