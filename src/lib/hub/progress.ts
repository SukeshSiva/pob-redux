import type { SkillPick } from "./levels";

/** What at least half of the builds do, by stars. */
const MOST = 0.5;

export type Standing = { have: number; of: number };
export function standing(wanted: Iterable<string | number>, mine: ReadonlySet<string | number>): Standing {
  const all = new Set(wanted);
  return { have: [...all].filter((x) => mine.has(x)).length, of: all.size };
}

export const mostNodes = (shares: ReadonlyMap<number, number>) => [...shares].filter(([, s]) => s >= MOST).map(([id]) => id);
export const mostSkills = (skills: SkillPick[], weight: number) => skills.filter((s) => s.weight / Math.max(1, weight) >= MOST).map((s) => s.name);

type Fact = { level: number; tier: number; kind: string; uncut: string | null };
export type Coming = { name: string; level: number; uncut: string | null; by: number[]; for: string | null };

/** How many levels ahead is worth keeping a gem for. */
export const AHEAD = 5;

/** Gems the builds use that open up within the next levels and that you do not have, soonest first. A support says which skill it is for. */
export function coming(skills: SkillPick[], facts: Readonly<Record<string, Fact>>, mine: ReadonlySet<string>, level: number, most = 6): Coming[] {
  const out = new Map<string, Coming & { weight: number }>();
  const add = (name: string, by: number[], weight: number, skill: string | null) => {
    const fact = facts[name];
    if (!fact || fact.kind === "lineage" || mine.has(name) || fact.level <= level || fact.level > level + AHEAD) return;
    if (weight <= (out.get(name)?.weight ?? 0)) return;
    out.set(name, { name, level: fact.level, uncut: fact.uncut, by, weight, for: skill });
  };
  for (const s of skills) {
    add(s.name, s.by, s.weight, null);
    for (const l of s.links) add(l.name, l.by, l.weight, s.name);
  }
  return [...out.values()]
    .sort((a, b) => b.weight - a.weight || a.level - b.level || a.name.localeCompare(b.name))
    .slice(0, most)
    .sort((a, b) => a.level - b.level || b.weight - a.weight)
    .map(({ weight: _, ...c }) => c);
}

/** Whether release `a` is newer than `b`, both as numbers with dots. */
export function newer(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split(".").map((n) => Number.parseInt(n, 10) || 0));
  for (let i = 0; i < Math.max(x!.length, y!.length); i++) {
    const d = (x![i] ?? 0) - (y![i] ?? 0);
    if (d) return d > 0;
  }
  return false;
}
