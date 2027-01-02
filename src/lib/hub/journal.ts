import { differences, type Diff } from "./diff";
import type { Character } from "./types";

export type Past = { at: number; level: number; treeVersion: string; nodes: number[]; skills: Character["skills"]; items: Character["items"]; stats: Character["stats"] };
export type Entry = { at: number; since: number; diff: Diff; stats: [Character["stats"], Character["stats"]] };

/** Older readings lack the numbers that were measured against another enemy; a number only one side has says nothing. */
const both = (a: Past["stats"], b: Past["stats"]) => a.filter((x) => b.some((y) => y.stat === x.stat));

/** What each new reading of the character brought, newest first. */
export function entries(past: Past[]): Entry[] {
  const out: Entry[] = [];
  for (let i = 1; i < past.length; i++) {
    const [a, b] = [past[i - 1]!, past[i]!];
    const diff = differences(a, b);
    if (diff) out.push({ at: b.at, since: a.at, diff, stats: [both(a.stats, b.stats), both(b.stats, a.stats)] });
  }
  return out.reverse();
}
