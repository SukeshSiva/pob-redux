import type { TNode } from "$lib/tree/model";

export type GoalStat = { stat: string; label: string; unit: string; start: number };
/** What can be aimed for, with a number to start from. */
export const GOALS: GoalStat[] = [
  { stat: "FireResist", label: "Fire resistance", unit: "%", start: 75 },
  { stat: "ColdResist", label: "Cold resistance", unit: "%", start: 75 },
  { stat: "LightningResist", label: "Lightning resistance", unit: "%", start: 75 },
  { stat: "ChaosResist", label: "Chaos resistance", unit: "%", start: 50 },
  { stat: "Life", label: "Life", unit: "", start: 2000 },
  { stat: "EnergyShield", label: "Energy shield", unit: "", start: 1000 },
  { stat: "Mana", label: "Mana", unit: "", start: 500 },
  { stat: "TotalEHP", label: "Toughness", unit: "", start: 10_000 },
  { stat: "CombinedDPS", label: "Damage", unit: "", start: 10_000 },
  { stat: "EffectiveMovementSpeedMod", label: "Movement speed", unit: "%", start: 30 },
];
/** PoB keeps movement speed as a factor: 1.3 is 30% faster. */
export const shownAs = (stat: string, value: number) => (stat === "EffectiveMovementSpeedMod" ? (value - 1) * 100 : value);

type Nodes = ReadonlyMap<number, Pick<TNode, "id" | "kind" | "asc" | "links" | "hidden">>;
const SKIP = new Set(["classStart", "ascStart", "onlyImage", "mastery", "socket"]);
/** The shortest way to every passive within `far` points of the tree, nearest first. */
export function nearby(nodes: Nodes, taken: ReadonlySet<number>, far: number): number[][] {
  const seen = new Set(taken);
  let edge: number[][] = [...taken].map((id) => [id]);
  const out: number[][] = [];
  for (let step = 0; step < far; step++) {
    const next: number[][] = [];
    for (const path of edge) {
      const at = nodes.get(path.at(-1)!);
      for (const id of at?.links ?? []) {
        const n = nodes.get(id);
        if (!n || seen.has(id) || n.hidden || SKIP.has(n.kind) || n.asc !== at!.asc) continue;
        seen.add(id);
        // The path starts on a taken passive, which costs nothing.
        const way = [...path, id];
        next.push(way);
        out.push(way.slice(1));
      }
    }
    edge = next;
  }
  return out;
}
