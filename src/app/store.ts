export interface Answer {
  /** How sure you were of the side you gave more birds to, 0.5 to 0.999. */
  c: number;
  right: boolean;
  topic: string;
  trap?: boolean;
}
export interface Memory {
  facts: Answer[];
  eyes: Answer[];
  /** Flocks brought home. */
  home: number[];
  long: number[];
  /** Rooms visited. */
  seen: string[];
}
const KEY = "flock-home-1";
const empty = (): Memory => ({ facts: [], eyes: [], home: [], long: [], seen: [] });

export const memory: Memory = (() => {
  try {
    return { ...empty(), ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Memory>) };
  } catch {
    return empty();
  }
})();
/** Everything stays in this browser. */
export function save(): void {
  try {
    memory.facts = memory.facts.slice(-400);
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    /* private windows may refuse; the game still works */
  }
}
export function forget(): void {
  Object.assign(memory, empty());
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to remove */
  }
}
