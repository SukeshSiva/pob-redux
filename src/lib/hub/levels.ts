import type { GearUse, SkillUse, Stage } from "./types";

/** The character level each act of the campaign ends around. */
const ACT_END = [14, 24, 34, 44, 52, 60];
export const ACTS = ACT_END.map((level, i) => ({ act: i + 1, level }));

/** The level a stage's own name promises: "Lvl 46-79" is good until 79, "Akt 2" until the end of act 2. */
export function levelInName(name: string): number | null {
  const range = /(?:\bl(?:v|vl|evel)s?\.?\s*)?\b(\d{1,3})\s*(?:-|–|to)\s*(\d{1,3})\b/i.exec(name);
  if (range && Number(range[1]) < Number(range[2]) && Number(range[2]) <= 100) return Number(range[2]);
  const level = /\bl(?:v|vl|evel)\.?\s*(\d{1,3})\b/i.exec(name);
  if (level && Number(level[1]) <= 100) return Number(level[1]);
  const act = /\ba(?:ct|kt)\.?\s*(\d)\b/i.exec(name);
  return act ? (ACT_END[Number(act[1]) - 1] ?? null) : null;
}

type Staged = { label: string; level: number; nodes: number[]; skills: SkillUse[]; items?: GearUse[]; stages: Stage[] };
export type Snapshot = { name: string; level: number; nodes: number[]; skills: SkillUse[]; items?: GearUse[]; exact: boolean };

/** The part of a build a character of `level` follows: the first one that reaches that level, or its last. Null means the build as it is. */
export function at(r: Staged, level: number | null): Snapshot {
  const whole: Stage = { name: r.label, level: r.level, nodes: r.nodes, skills: r.skills, items: r.items };
  if (level === null) return { ...whole, level: levelInName(r.label) ?? r.level, exact: true };
  const parts = (r.stages.length ? r.stages : [whole])
    .filter((s) => s.skills.length)
    .map((s) => ({ ...s, level: levelInName(s.name) ?? s.level }))
    .sort((a, b) => a.level - b.level);
  const found = parts.find((s) => s.level >= level) ?? parts.at(-1) ?? whole;
  return { ...found, exact: Math.abs(found.level - level) <= 12 };
}

/** `weight` is the stars of the builds in `by` added up. */
export type Pick = { name: string; by: number[]; weight: number };
export type SkillPick = Pick & { links: Pick[] };

const ranked = <T extends Pick>(m: Map<string, T>) => [...m.values()].sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));

/** Some guides list a support first. The skill it is in leads its group; a group of only supports is no skill. */
export const led = (skills: SkillUse[], isSupport: (name: string) => boolean): SkillUse[] =>
  skills.flatMap((s) => {
    if (!isSupport(s.name)) return [s];
    const lead = s.links.find((l) => !isSupport(l));
    return lead ? [{ ...s, name: lead, links: [s.name, ...s.links.filter((l) => l !== lead)] }] : [];
  });

/** Every skill the builds use, most common first, with the supports they put in it. `kin` gives all levels of a support one name; the one most builds use is shown. */
export function blendSkills(builds: { id: number; skills: SkillUse[]; rank?: number }[], kin: (support: string) => string = (s) => s): SkillPick[] {
  const skills = new Map<string, { name: string; by: number[]; weight: number; links: Map<string, Pick & { as: Map<string, number> }> }>();
  for (const b of builds) {
    for (const s of b.skills) {
      const row = skills.get(s.name) ?? { name: s.name, by: [] as number[], weight: 0, links: new Map<string, Pick & { as: Map<string, number> }>() };
      skills.set(s.name, row);
      if (!row.by.includes(b.id)) {
        row.by.push(b.id);
        row.weight += b.rank ?? 1;
      }
      for (const link of s.links) {
        const l = row.links.get(kin(link)) ?? { name: link, by: [] as number[], weight: 0, as: new Map<string, number>() };
        row.links.set(kin(link), l);
        l.as.set(link, (l.as.get(link) ?? 0) + (b.rank ?? 1));
        if (!l.by.includes(b.id)) {
          l.by.push(b.id);
          l.weight += b.rank ?? 1;
        }
      }
    }
  }
  return ranked(new Map([...skills].map(([k, v]) => [k, { name: v.name, by: v.by, weight: v.weight, links: ranked(new Map([...v.links].map(([key, { as, by, weight }]) => [key, { name: [...as].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0], by, weight }]))) }])));
}

export function countNodes(builds: { nodes: number[] }[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const b of builds) for (const id of new Set<number>(b.nodes)) out.set(id, (out.get(id) ?? 0) + 1);
  return out;
}

/** The heatmap value of something taken by `share` (0 to 1) of the builds, for a filter that means what it says. */
export function heatAt(share: number, ranks: number[]): number {
  const total = ranks.reduce((a, b) => a + b, 0);
  const least = Math.min(...ranks);
  return total > least ? (share * total - least) / (total - least) : 1;
}

/** What share of the builds takes each passive, from 0 to 1; a rating is how often a build counts. */
export function nodeShare(builds: { nodes: number[]; rank: number }[]): Map<number, number> {
  const total = builds.reduce((n, b) => n + b.rank, 0);
  const sum = new Map<number, number>();
  for (const b of builds) for (const id of new Set<number>(b.nodes)) sum.set(id, (sum.get(id) ?? 0) + b.rank);
  return new Map([...sum].map(([id, n]) => [id, n / total]));
}
/** 0 for a passive only the lowest rated build takes, 1 for one they all take. */
export function heatShare(builds: { nodes: number[]; rank: number }[]): Map<number, number> {
  const ranks = builds.map((b) => b.rank);
  return new Map([...nodeShare(builds)].map(([id, s]) => [id, heatAt(s, ranks)]));
}

export type Verdict = "better" | "even" | "worse";
/** Within 3% is even: smaller differences come down to rolls. */
export const verdict = (score: number): Verdict => (score > 0.03 ? "better" : score < -0.03 ? "worse" : "even");

/** A change as a share of what was there, capped so one tiny base cannot drown out everything else. */
export const change = (d: { from: number; to: number } | undefined): number => (!d ? 0 : d.from > 0 ? Math.max(-1, Math.min(3, d.to / d.from - 1)) : d.to > 0 ? 1 : 0);

/** PoB's notes in front of a line, which can hold braces of their own. */
const TAGS = /\{(?:[^{}]|\{[^{}]*\})*\}/g;
/** A line's kind of affix, with its numbers taken out, so two rolls of one affix read the same. */
export const affixKind = (line: string) => line.replace(TAGS, "").replace(/\^x[0-9a-f]{6}|\^\d/gi, "").replace(/[+-]?\(?\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?\))?/g, "#").trim();

export type Affix = { kind: string; line: string };
/** The affix lines of an item in PoB's text form. */
export function affixes(text: string): Affix[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const from = lines.findIndex((l) => /^Implicits:/i.test(l));
  if (from < 0) return [];
  return lines
    .slice(from + 1)
    .filter((l) => l && !/^(Corrupted|Mirrored|Sanctified|Rune:|Requires|--)/i.test(l))
    .map((l) => ({ kind: affixKind(l), line: l.replace(TAGS, "") }))
    .filter((a) => a.kind.length > 3);
}

/** Only what the item itself rolled: not its base's own lines, and nothing a rune or enchantment put there. */
export function rolls(text: string): Affix[] {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => /^\s*Implicits:/i.test(l));
  const skip = Number(lines[at]?.match(/\d+/)?.[0] ?? 0);
  const own = lines.slice(at + 1).filter((l) => l.trim()).slice(skip).filter((l) => !/\{(?:rune|enchant|implicit)\}|^\s*(?:\{.*\})?(?:Bonded:|Charm Slots:|Has \d+ Charm Slots?$|Used when )/i.test(l));
  return at < 0 ? [] : affixes(["Implicits: 0", ...own].join("\n"));
}

/** Guide sites put a wish in an item's name where the author left the item open. */
export const isWish = (item: { name: string }) => /^(look for|imported\b|any\b|campaign example)/i.test(item.name);
