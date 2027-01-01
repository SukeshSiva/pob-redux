import { affixes, isWish } from "./levels";
import type { GearUse } from "./types";

/** One affix good builds have in a slot, with a roll to aim for. */
export type Target = { kind: string; line: string; value: number | null; by: number[]; weight: number; have: boolean };

const number = (line: string) => {
  const found = line.match(/\d+(?:\.\d+)?/g)?.map(Number);
  return found?.length ? found.reduce((a, b) => a + b, 0) / found.length : null;
};
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)] ?? null;

/** The affixes the builds share in one slot, most common first. The line is the one with the middle roll, as the best is rarely for sale. */
export function targets(theirs: { id: number; rank: number; item: GearUse }[], mine: string): Target[] {
  const have = new Set(affixes(mine).map((a) => a.kind));
  const rows = new Map<string, { lines: { line: string; value: number | null }[]; by: Map<number, number> }>();
  for (const { id, rank, item } of theirs) {
    if (item.rarity === "UNIQUE" || item.rarity === "RELIC" || isWish(item) || !item.text) continue;
    for (const a of affixes(item.text)) {
      const row: { lines: { line: string; value: number | null }[]; by: Map<number, number> } = rows.get(a.kind) ?? { lines: [], by: new Map() };
      rows.set(a.kind, row);
      row.lines.push({ line: a.line, value: number(a.line) });
      row.by.set(id, rank);
    }
  }
  return [...rows]
    .map(([kind, r]) => {
      const value = middle(r.lines.flatMap((l) => (l.value === null ? [] : [l.value])));
      const line = r.lines.find((l) => l.value === value)?.line ?? r.lines[0]!.line;
      return { kind, line, value, by: [...r.by.keys()], weight: [...r.by.values()].reduce((a, b) => a + b, 0), have: have.has(kind) };
    })
    .sort((a, b) => b.weight - a.weight || a.kind.localeCompare(b.kind))
    .slice(0, 8);
}

/** An item that has just these affixes, for a search of everything like it. */
export const wishItem = (base: string, lines: string[]) => ["Rarity: RARE", "New Item", base, "Implicits: 0", ...lines].join("\n");

/** How many of the wanted affixes an item has. */
export function matches(text: string, wanted: Target[]): { have: number; of: number } {
  const own = new Set(affixes(text).map((a) => a.kind));
  return { have: wanted.filter((t) => own.has(t.kind)).length, of: wanted.length };
}
