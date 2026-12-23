/** One flock, one test: who is really ill among the birds that test positive? */
export interface Flagged {
  ill: number;
  found: number;
  missed: number;
  falseAlarm: number;
  clear: number;
  /** Chance that a bird with a positive test is really ill. */
  chance: number;
}
export function flag(n: number, rate: number, catches: number, clears: number): Flagged {
  const ill = Math.round(n * rate);
  const found = Math.round(ill * catches);
  const well = n - ill;
  const falseAlarm = Math.round(well * (1 - clears));
  const p = (rate * catches) / (rate * catches + (1 - rate) * (1 - clears));
  return { ill, found, missed: ill - found, falseAlarm, clear: well - falseAlarm, chance: p };
}
