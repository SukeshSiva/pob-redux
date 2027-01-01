import { isWish, type Snapshot } from "./levels";
import type { GearUse, SkillUse } from "./types";

type Side = { level: number; nodes: number[]; skills: SkillUse[]; items?: GearUse[]; treeVersion?: string };
/** What is different between two readings of one build. */
export type Diff = { level: [number, number] | null; added: string[]; removed: string[]; nodesIn: number[]; nodesOut: number[] };

/** Everything a build runs and wears, in words. Guides' wishes are notes, not items. */
function parts(s: Side): Set<string> {
  const out = new Set<string>();
  for (const skill of s.skills) {
    out.add(skill.name);
    for (const link of skill.links) out.add(`${link} in ${skill.name}`);
  }
  for (const i of s.items ?? []) if (!isWish(i)) out.add(`${i.name.split(",")[0]!.trim()} (${i.slot.toLowerCase()})`);
  return out;
}

export function differences(before: Side, after: Side): Diff | null {
  const [a, b] = [parts(before), parts(after)];
  /** A skill that came or went speaks for its supports. */
  const own = (x: string, other: Set<string>) => !x.includes(" in ") || other.has(x.slice(x.lastIndexOf(" in ") + 4));
  const added = [...b].filter((x) => !a.has(x) && own(x, a));
  const removed = [...a].filter((x) => !b.has(x) && own(x, b));
  // Passive ids mean something else on another patch's tree.
  const sameTree = before.treeVersion === after.treeVersion;
  const [na, nb] = [new Set(before.nodes), new Set(after.nodes)];
  const nodesIn = sameTree ? [...nb].filter((n) => !na.has(n)) : [];
  const nodesOut = sameTree ? [...na].filter((n) => !nb.has(n)) : [];
  const level: Diff["level"] = before.level === after.level ? null : [before.level, after.level];
  return added.length || removed.length || nodesIn.length || nodesOut.length || level ? { level, added, removed, nodesIn, nodesOut } : null;
}

/** How much of a list takes each skill, support and unique, from 0 to 1. */
export function taste(builds: { skills: SkillUse[]; items: GearUse[] }[]): Record<string, number> {
  const count = new Map<string, number>();
  for (const b of builds) {
    const own = new Set([...b.skills.flatMap((s) => [s.name, ...s.links]), ...b.items.filter((i) => i.rarity === "UNIQUE").map((i) => i.name.split(",")[0]!.trim())]);
    for (const x of own) count.set(x, (count.get(x) ?? 0) + 1);
  }
  return Object.fromEntries([...count].map(([name, n]) => [name, n / builds.length]));
}
export type Trend = { name: string; from: number; to: number };
/** What a good part of the list took up or dropped, biggest change first. */
export function trends(before: Record<string, number>, after: Record<string, number>, least = 0.2): Trend[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .map((name) => ({ name, from: before[name] ?? 0, to: after[name] ?? 0 }))
    .filter((t) => Math.abs(t.to - t.from) >= least - 1e-9)
    .sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from) || a.name.localeCompare(b.name));
}

/** Where two trees stand on the pair colours: 0 only the first, 1 only the second, 0.5 both. */
export function pairShare(a: Pick<Snapshot, "nodes">, b: Pick<Snapshot, "nodes">): Map<number, number> {
  const out = new Map(a.nodes.map((id) => [id, 0]));
  for (const id of b.nodes) out.set(id, out.has(id) ? 0.5 : 1);
  return out;
}
