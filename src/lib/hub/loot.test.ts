import assert from "node:assert/strict";
import { test } from "node:test";
import { allLoot, END_ACT } from "./loot";
import type { GearUse, Stage } from "./types";

const item = (name: string, base: string, rarity = "RARE", slot = "Helmet"): GearUse => ({ name, base, rarity, slot });
const stage = (name: string, level: number, items: GearUse[]): Stage => ({ name, level, nodes: [], skills: [], items });

test("every item of every act, once, at the first act that wears it", () => {
  const list = allLoot([
    { id: 1, label: "A", level: 95, items: [item("Abyssus, Helm", "Helm", "UNIQUE")], stages: [stage("Act 1", 18, [item("Rusty", "Cap")]), stage("Act 2", 33, [item("Shiny", "Cap"), item("Abyssus, Helm", "Helm", "UNIQUE")])] },
    { id: 2, label: "B", level: 90, items: [item("Other", "Cap"), item("Ring of x", "Ruby Ring", "MAGIC", "Ring 2")], stages: [] },
  ]);
  assert.deepEqual(list.map((i) => [i.key, i.act, i.by.length]), [["b:Cap", 1, 2], ["u:Abyssus", 2, 1], ["b:Ruby Ring", END_ACT, 1]]);
  assert.equal(list[2]!.slot, "Ring");
});

test("a unique a guide only names gets its base, and a wish is no item", () => {
  const builds = [{ id: 1, label: "A", level: 95, items: [item("Mageblood", "", "UNIQUE", "Belt"), item("Any Helmet", "Cap", "UNIQUE"), item("Nobody knows", "", "UNIQUE")], stages: [] }];
  assert.deepEqual(allLoot(builds, new Map([["Mageblood", "Utility Belt"]])).map((i) => i.base), ["Utility Belt"]);
});
