/** Marking schemes with negative marks: when is an answer worth giving? */
export interface Scheme {
  id: string;
  name: string;
  win: number;
  lose: number;
  options: number;
}
export const SCHEMES: Scheme[] = [
  { id: "neet", name: "NEET, JEE Main", win: 4, lose: 1, options: 4 },
  { id: "cat", name: "CAT", win: 3, lose: 1, options: 4 },
  { id: "upsc", name: "UPSC Prelims", win: 2, lose: 2 / 3, options: 4 },
];
/** Expected marks for answering when your true chance is p. Leaving it blank is worth 0. */
export const worth = (s: Scheme, p: number): number => p * s.win - (1 - p) * s.lose;
/** Answer whenever your true chance is above this. */
export const breakEven = (s: Scheme): number => s.lose / (s.win + s.lose);
