import { stripPobText } from "$lib/pobtext";
import type { TNode } from "$lib/tree/model";
import { ACTS, at, levelInName, type Snapshot } from "./levels";
import type { GearUse, SkillUse, Stage } from "./types";

type Nodes = ReadonlyMap<number, Pick<TNode, "id" | "kind" | "asc" | "links">>;
/** What is needed to cut a build down to a level: the tree to walk and the level each gem needs. */
export type Known = { nodes: Nodes | null; gemLevel: (name: string) => number | undefined };
type Staged = { label: string; level: number; nodes: number[]; skills: SkillUse[]; items?: GearUse[]; stages: Stage[] };

export type StepMode = "acts" | "fives" | "tens" | "maps";
export type StepStone = { name: string; level: number | null };
const every = (n: number): StepStone[] => Array.from({ length: Math.floor(95 / n) }, (_, i) => ({ name: String((i + 1) * n), level: (i + 1) * n }));
const END: StepStone = { name: "Endgame", level: null };

/** The same steps for every build, whatever parts its author split it into. */
export const STEPS: Record<StepMode, { name: string; stones: StepStone[] }> = {
  acts: { name: "Acts", stones: [...ACTS.map((a) => ({ name: `Act ${a.act}`, level: a.level })), END] },
  fives: { name: "Every 5 levels", stones: [...every(5), END] },
  tens: { name: "Every 10 levels", stones: [...every(10), END] },
  maps: { name: "Maps", stones: [{ name: "Tier 1-5", level: 70 }, { name: "Tier 6-10", level: 78 }, { name: "Tier 11-15", level: 85 }, END] },
};

/** Levels by which Path of Building counts another act's 4 quest points as earned. */
const QUESTS = [16, 33, 46, 54, 61, 65];
export const pointsAt = (level: number) => level - 1 + QUESTS.filter((l) => l <= level).length * 4;
/** Ascendancy points at the level most players finish each trial. */
export const ascendancyAt = (level: number) => [22, 38, 65, 75].filter((l) => l <= level).length * 2;

/** The part of a tree that `points` pay for, grown from the class start: what an earlier part of the guide takes first, then the nearest. */
export function trimTree(ids: number[], nodes: Nodes, first: ReadonlySet<number>, points: number, ascendancy: number): number[] {
  const want = new Set(ids);
  const left = { main: points, asc: ascendancy };
  const out: number[] = [];
  const queued = new Set<number>();
  const edge: { id: number; early: boolean; far: number }[] = [];
  const add = (id: number, far: number) => {
    if (!want.has(id) || queued.has(id)) return;
    queued.add(id);
    edge.push({ id, early: first.has(id), far });
  };
  for (const id of ids) {
    if (nodes.get(id)?.links.some((l) => ["classStart", "ascStart"].includes(nodes.get(l)?.kind ?? ""))) add(id, 0);
  }
  while (edge.length) {
    let best = 0;
    for (let i = 1; i < edge.length; i++) {
      const [a, b] = [edge[i]!, edge[best]!];
      if (a.early !== b.early ? a.early : a.far < b.far) best = i;
    }
    const [next] = edge.splice(best, 1);
    const n = nodes.get(next!.id)!;
    const pool = n.asc ? "asc" : "main";
    if (left[pool] <= 0) continue;
    left[pool]--;
    out.push(n.id);
    for (const l of n.links) add(l, next!.far + 1);
  }
  return out;
}

/** The level each passive of a tree is for, taking `first` before the rest; none later than `top`, the level the tree is made for. */
export function nodeLevels(ids: number[], nodes: Nodes, first: ReadonlySet<number>, top: number): [number, number][] {
  const taken = { main: 0, asc: 0 };
  return trimTree(ids, nodes, first, Infinity, Infinity).map((id) => {
    const asc = !!nodes.get(id)!.asc;
    const nth = ++taken[asc ? "asc" : "main"];
    let level = 1;
    while (level < top && (asc ? ascendancyAt(level) : pointsAt(level)) < nth) level++;
    return [id, first.has(id) ? 1 : level];
  });
}

/** The author's own part is close enough to use as it stands. */
const CLOSE = 5;

/** Any build as it could look at a level: the author's part for it, or the next one cut down to the points and gems that level has. */
export function stepped(r: Staged, level: number | null, known: Known): Snapshot {
  const snap = at(r, level);
  if (level === null) return snap;
  const own = snap.level >= level && snap.level - level <= CLOSE;
  const before = r.stages.filter((s) => s.nodes.length && (levelInName(s.name) ?? s.level) < level).at(-1);
  const usable = (name: string) => (known.gemLevel(name) ?? 1) <= level;
  const cut = (skills: SkillUse[]) => skills.filter((s) => usable(s.name)).map((s) => ({ ...s, links: s.links.filter(usable) }));
  const skills = cut(snap.skills);
  let nodes = snap.nodes;
  if (!own && known.nodes && snap.level > level) {
    const trimmed = trimTree(nodes, known.nodes, new Set(before?.nodes ?? []), pointsAt(level), ascendancyAt(level));
    if (trimmed.length) nodes = trimmed;
  }
  return { ...snap, nodes, skills: skills.length || !before ? skills : cut(before.skills), exact: own };
}

/** What a build can already wear at a level. An item whose level nobody wrote down counts only in the author's own part. */
export function wearable(r: Staged & { items: GearUse[] }, level: number): GearUse[] {
  const snap = at(r, level);
  const needs = new Map(r.items.map((i) => [i.name, Number(/^LevelReq: (\d+)/m.exec(i.text ?? "")?.[1] ?? NaN)]));
  const near = snap.level - level <= 10;
  return (snap.items ?? []).filter((i) => {
    const need = Number(/^LevelReq: (\d+)/m.exec(i.text ?? "")?.[1] ?? needs.get(i.name) ?? NaN);
    return Number.isNaN(need) ? near : need <= level;
  });
}

/** `weight` is the stars of the builds in `by` added up. */
export type MustHave = { name: string; base: string; slot: string; unique: boolean; by: number[]; weight?: number; text?: string };
/** Whether one of these items is it: a unique by name, anything else by base. */
export const hasItem = (items: { name: string; title?: string | null; baseName?: string | null }[], m: MustHave) =>
  items.some((i) => (m.unique ? stripPobText(i.title ?? i.name).split(",")[0]!.trim() === m.name : i.baseName === m.name));
type Geared = Staged & { id: number; rank?: number; items: GearUse[] };

const LATE = 75;
/** What a build wears at a level. At the end that is any of its endgame versions, as guides list several budgets. */
function worn(b: Geared, level: number | null): GearUse[] {
  if (level !== null) return wearable(b, level);
  return [...b.items, ...b.stages.filter((s) => (levelInName(s.name) ?? s.level) >= LATE).flatMap((s) => s.items ?? [])];
}

/** Items the builds with a part for this level share: uniques two of them wear, and bases a good part of them do. */
export function mustHaves(builds: Geared[], level: number | null, least = 0.25): { of: number; items: MustHave[] } {
  const parts = builds.map((b) => ({ id: b.id, rank: b.rank ?? 1, all: b, items: worn(b, level) })).filter((p) => p.items.length);
  const found = new Map<string, MustHave>();
  for (const { id, rank, all, items } of parts) {
    for (const i of items) {
      const unique = i.rarity === "UNIQUE" || i.rarity === "RELIC";
      if (/^(look for|any\b|campaign)/i.test(i.name) || (!unique && (!i.base || /Flask|Charm|Ring|Amulet|Belt|Jewel/.test(i.slot)))) continue;
      const name = unique ? i.name.split(",")[0]!.trim() : i.base;
      const row = found.get(name) ?? { name, base: i.base, slot: i.slot.replace(/( \d+)?( Swap)?$/, ""), unique, by: [], weight: 0 };
      found.set(name, row);
      if (!row.by.includes(id)) {
        row.by.push(id);
        row.weight! += rank;
      }
      row.text ??= i.text ?? all.items.find((x) => x.name === i.name)?.text;
    }
  }
  const items = [...found.values()].filter((i) => (i.unique || i.by.length / parts.length >= least) && (parts.length < 2 || i.by.length > 1));
  return { of: parts.length, items: items.sort((a, b) => b.weight! - a.weight! || b.by.length - a.by.length || Number(b.unique) - Number(a.unique) || a.name.localeCompare(b.name)) };
}
