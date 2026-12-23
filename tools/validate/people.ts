import { readFileSync } from "node:fs";

export interface Trial {
  /** Confidence mapped to the 50 to 100% scale the app uses. The study's 0% meant "a guess", which is 50% with two options. */
  c: number;
  right: boolean;
  seconds: number;
}
export type Task = "knowledge" | "memory" | "vision" | "reasoning";

/** 181 people, 4 tasks, 40 two-option questions each. Mazancieux et al. (2020), from the Confidence Database (CC0). */
export function people(): Map<number, Record<Task, Trial[]>> {
  const out = new Map<number, Record<Task, Trial[]>>();
  const lines = readFileSync(new URL("../../data/people/mazancieux-2018.csv", import.meta.url), "utf8").trim().split(/\r?\n/).slice(1);
  for (const l of lines) {
    const [id, task, conf, right, sec] = l.split(",");
    const p = out.get(+id) ?? { knowledge: [], memory: [], vision: [], reasoning: [] };
    p[task as Task].push({ c: 0.5 + +conf / 200, right: right === "1", seconds: +sec });
    out.set(+id, p);
  }
  return out;
}
