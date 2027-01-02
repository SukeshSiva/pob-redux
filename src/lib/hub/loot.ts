import { ACTS, levelInName } from "./levels";
import type { GearUse, Stage } from "./types";

/** An item some build names, at the first part of the game one of them wears it. `act` 7 is the endgame. */
export type LootItem = { key: string; name: string; base: string; unique: boolean; slot: string; act: number; by: number[]; text?: string };
type Geared = { id: number; label: string; level: number; items: GearUse[]; stages: Stage[] };

export const END_ACT = ACTS.length + 1;
export const actName = (act: number) => (act === END_ACT ? "Endgame" : `Act ${act}`);
const actOf = (level: number) => ACTS.find((a) => level <= a.level)?.act ?? END_ACT;

/** Everything these builds wear in any part of the game, each item once. `bases` knows the base of a unique a guide only names, `levels` the level an item can be worn at. */
export function allLoot(builds: Geared[], bases: ReadonlyMap<string, string> = new Map(), levels: ReadonlyMap<string, number> = new Map()): LootItem[] {
  const found = new Map<string, LootItem>();
  for (const b of builds) {
    const staged = b.stages.filter((s) => s.items?.length).map((s) => ({ act: actOf(levelInName(s.name) ?? s.level), items: s.items! }));
    for (const { act, items } of [...staged, { act: actOf(levelInName(b.label) ?? b.level), items: b.items }]) {
      for (const i of items) {
        const unique = i.rarity === "UNIQUE" || i.rarity === "RELIC";
        const short = i.name.split(",")[0]!.trim();
        const base = i.base || (unique ? (bases.get(short) ?? "") : "");
        if (!base || (unique && /^(look for|any\b|campaign)/i.test(short))) continue;
        const name = unique ? short : base;
        // A guide may list an item long before it can be worn.
        const needs = Number(/^LevelReq: (\d+)/m.exec(i.text ?? "")?.[1] ?? levels.get(name) ?? 0);
        const from = Math.max(act, actOf(needs));
        const key = `${unique ? "u" : "b"}:${name}`;
        const row = found.get(key) ?? { key, name, base, unique, slot: i.slot.replace(/( \d+)?( Swap)?$/, ""), act: from, by: [] };
        found.set(key, row);
        row.act = Math.min(row.act, from);
        if (!row.by.includes(b.id)) row.by.push(b.id);
        row.text ??= unique ? i.text : undefined;
      }
    }
  }
  return [...found.values()].sort((a, b) => a.act - b.act || b.by.length - a.by.length || Number(b.unique) - Number(a.unique) || a.name.localeCompare(b.name));
}
