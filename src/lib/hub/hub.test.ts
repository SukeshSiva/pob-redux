// @ts-expect-error bun supplies this module when it runs the tests
import { describe, expect, test } from "bun:test";
import { affixes, affixKind, at, blendSkills, change, countNodes, heatAt, heatShare, isWish, levelInName, verdict } from "./levels";
import { mustHaves, nodeLevels, pointsAt, stepped, trimTree } from "./steps";
import { cutWith, family, opener, row } from "./sockets";
import { coming, mostNodes, mostSkills, newer, standing } from "./progress";
import { curate, trustOf, type Candidate, styles } from "./curate";
import { weather } from "$lib/tree/scene";

const stage = (name: string, level: number, skill: string) => ({ name, level, nodes: [level], skills: [{ name: skill, links: ["A"] }] });

describe("levels", () => {
  test("a stage's name gives its level", () => {
    expect(levelInName("Bleed Perforate (lvl 46-79)")).toBe(79);
    expect(levelInName("Lvl 65")).toBe(65);
    expect(levelInName("Endgame Lv 83 - Bleed Combo")).toBe(83);
    expect(levelInName("lowepe - Akt 4")).toBe(44);
    expect(levelInName("Act 1")).toBe(14);
    expect(levelInName("Endgame")).toBeNull();
  });
  test("a level follows the first stage that reaches it", () => {
    const r = { label: "Guide", level: 90, nodes: [], skills: [{ name: "Late", links: [] }], stages: [stage("Endgame", 90, "Late"), stage("Act 2", 5, "Early")] };
    expect(at(r, 20)).toMatchObject({ name: "Act 2", level: 24, exact: true });
    expect(at(r, 50)).toMatchObject({ name: "Endgame", exact: false });
    expect(at(r, 99)).toMatchObject({ name: "Endgame" });
    expect(at(r, null).skills[0]!.name).toBe("Late");
    expect(at({ ...r, stages: [] }, 20)).toMatchObject({ name: "Guide", exact: false });
  });
  test("skills and passives are counted once per build", () => {
    const skills = blendSkills([
      { id: 1, skills: [{ name: "X", links: ["A", "B"] }, { name: "X", links: ["A"] }] },
      { id: 2, skills: [{ name: "X", links: ["B"] }, { name: "Y", links: [] }] },
    ]);
    expect(skills.map((s) => [s.name, s.by])).toEqual([["X", [1, 2]], ["Y", [2]]]);
    expect(skills[0]!.links.map((l) => [l.name, l.by.length])).toEqual([["B", 2], ["A", 1]]);
    const counts = countNodes([{ nodes: [1, 2, 2] }, { nodes: [1] }, { nodes: [1, 2] }]);
    expect(counts).toEqual(new Map([[1, 3], [2, 2]]));
    const even = [{ nodes: [1, 2, 2], rank: 1 }, { nodes: [1], rank: 1 }, { nodes: [1, 2], rank: 1 }];
    expect(heatShare(even)).toEqual(new Map([[1, 1], [2, 0.5]]));
    expect(heatShare([{ nodes: [1, 2], rank: 4 }, { nodes: [1], rank: 1 }]).get(2)).toBe(0.75);
  });
  test("weather runs from blue to red", () => {
    expect(weather(0)).toBe("58,58,255");
    expect(weather(1)).toBe("255,30,30");
    expect(weather(2)).toBe("255,30,30");
  });
});

describe("items", () => {
  test("verdicts leave small changes even", () => {
    expect([0.1, 0.02, -0.02, -0.1].map(verdict)).toEqual(["better", "even", "even", "worse"]);
    expect(change({ from: 100, to: 120 })).toBeCloseTo(0.2);
    expect(change({ from: 0, to: 5 })).toBe(1);
    expect(change(undefined)).toBe(0);
  });
  test("two rolls of one affix read the same", () => {
    expect(affixKind("{crafted}+45 to maximum Life")).toBe(affixKind("+112 to maximum Life"));
    expect(affixes("Rarity: RARE\nX\nRing\nImplicits: 1\n+5% to all Resistances\n{range:0.5}+(20-30) to Strength\nCorrupted").map((a) => a.kind)).toEqual(["#% to all Resistances", "# to Strength"]);
    expect([{ name: "Look for Life and Resistances" }, { name: "Beetlebite" }].map(isWish)).toEqual([true, false]);
  });
});

describe("top builds", () => {
  const c = (id: string, mainSkill: string, author: string, trust: number): Candidate => ({ id, title: id, author, site: "s", mainSkill, ascendancy: null, url: null, community: null, trust, why: "" });
  test("a second build of one skill gives way to a different one", () => {
    expect(curate([c("a", "Slam", "x", 0.9), c("b", "Slam", "y", 0.85), c("c", "Spin", "z", 0.6)], 2).map((x) => x.id)).toEqual(["a", "c"]);
  });
  test("an old build or an old tree counts for less", () => {
    const now = Date.parse("2026-12-31");
    const b = { votes: 5, imports: 10, updated_at: "2026-12-30", tree_version: "1_0" };
    expect(trustOf(b, "1_0", now)).toBeGreaterThan(trustOf({ ...b, updated_at: "2026-06-01" }, "1_0", now));
    expect(trustOf(b, "1_0", now)).toBeGreaterThan(trustOf({ ...b, tree_version: "0_5" }, "1_0", now));
  });
});

describe("stars", () => {
  const skills = (name: string) => [{ name, links: [] }];
  test("a favourite moves its picks up, and equal stars leave the plain count", () => {
    const builds = (rank: number) => [{ id: 1, rank, skills: skills("Mine") }, { id: 2, rank: 1, skills: skills("Common") }, { id: 3, rank: 1, skills: skills("Common") }];
    expect(blendSkills(builds(5))[0]!.name).toBe("Mine");
    expect(blendSkills(builds(1))[0]!.name).toBe("Common");
  });
  test("half of the builds is the middle of the filter", () => {
    expect(heatAt(0.5, [1, 1, 1, 1])).toBeCloseTo(1 / 3);
    expect(heatAt(1, [5, 1])).toBe(1);
  });
});

describe("world lists", () => {
  const guide = (title: string, author: string, style: string, trust: number) => ({ id: title, title, author, site: "x", mainSkill: null, ascendancy: "A", url: title, community: null, trust, why: "", style });
  test("one list per way of playing, one guide per author, most trusted first", () => {
    const got = styles([guide("a", "Ann", "Bleed", 0.5), guide("b", "Bob", "Cyclone", 0.7), guide("c", "ann", "Bleed", 0.6), guide("d", "Cat", "Bleed", 0.4)]);
    expect(got.map((s) => [s.name, s.guides.map((g) => g.title)])).toEqual([["Bleed", ["c", "d"]], ["Cyclone", ["b"]]]);
  });
});

describe("must have", () => {
  const item = (slot: string, name: string, base: string, rarity: string) => ({ slot, name, base, rarity });
  const green = (slot: string) => item(slot, "Greentusk, Sanctuary Sword", "Sanctuary Sword", "UNIQUE");
  const geared = (id: number, items: ReturnType<typeof item>[], stages: unknown[] = []) => ({ id, label: `b${id}`, level: 90, nodes: [], skills: [], items, stages }) as unknown as Parameters<typeof mustHaves>[0][number];
  const helm = item("Helmet", "Doom Veil, Iron Helm", "Iron Helm", "RARE");

  test("a unique two builds share is listed once each, whatever the slot", () => {
    const { of, items } = mustHaves([geared(1, [green("Weapon 1 Swap"), green("Weapon 2 Swap")]), geared(2, [green("Weapon 1")]), ...[3, 4, 5, 6, 7, 8, 9].map((i) => geared(i, [helm]))], null);
    expect(of).toBe(9);
    expect(items.map((i) => [i.name, i.slot, i.by.length])).toEqual([["Iron Helm", "Helmet", 7], ["Greentusk", "Weapon", 2]]);
  });
  test("an early level only counts builds with a part for it", () => {
    const act1 = { name: "Act 1", level: 14, nodes: [1], skills: [{ name: "X", links: [] }], items: [helm] };
    const { of, items } = mustHaves([geared(1, [green("Weapon 1")], [act1]), geared(2, [green("Weapon 1")])], 14);
    expect(of).toBe(1);
    expect(items.map((i) => i.name)).toEqual(["Iron Helm"]);
  });
});

describe("stepping stones", () => {
  // start 0 - 1 - 2 - 3 - 4, and 1 - 5
  const links: Record<number, number[]> = { 0: [1], 1: [0, 2, 5], 2: [1, 3], 3: [2, 4], 4: [3], 5: [1] };
  const nodes = new Map(Object.entries(links).map(([id, l]) => [Number(id), { id: Number(id), kind: id === "0" ? "classStart" : "normal", asc: null, links: l }])) as unknown as Parameters<typeof trimTree>[1];

  test("a tree is cut to its points and stays joined to the start", () => {
    expect(trimTree([4, 3, 2, 1, 5], nodes, new Set(), 3, 0)).toEqual([1, 2, 5]);
    expect(trimTree([4, 3, 2, 1, 5], nodes, new Set([1, 2, 3]), 3, 0)).toEqual([1, 2, 3]);
    expect(trimTree([4, 3, 2, 1, 5], nodes, new Set(), 99, 0)).toHaveLength(5);
  });
  test("a build without parts only keeps gems its level can use", () => {
    const need: Record<string, number> = { Early: 1, Late: 41, Weak: 1, Strong: 60 };
    const r = { label: "One build", level: 90, nodes: [1, 2], skills: [{ name: "Early", links: ["Weak", "Strong"] }, { name: "Late", links: [] }], stages: [] };
    const known = { nodes, gemLevel: (n: string) => need[n] };
    expect(stepped(r, 10, known)).toMatchObject({ exact: false, skills: [{ name: "Early", links: ["Weak"] }] });
    expect(stepped(r, null, known).skills).toHaveLength(2);
  });
  test("points grow with the level", () => {
    expect(pointsAt(1)).toBe(0);
    expect(pointsAt(50)).toBe(61);
    expect(pointsAt(100)).toBe(123);
  });
});

describe("progress", () => {
  const fact = (level: number, kind = "support") => ({ level, tier: 1, kind, uncut: `Uncut Gem (${level})` });
  const pick = (name: string, weight: number, links: { name: string; by: number[]; weight: number }[] = []) => ({ name, by: [1], weight, links });
  test("a gem is coming when it opens within five levels and you lack it", () => {
    const facts = { Now: fact(50, "skill"), Soon: fact(52, "skill"), Late: fact(56, "skill"), Mine: fact(53), Link: fact(55), Old: fact(54, "lineage") };
    const link = (name: string, weight = 1) => ({ name, by: [1], weight });
    const got = coming([pick("Now", 3, [link("Link"), link("Mine"), link("Old")]), pick("Soon", 2, [link("Link", 2)]), pick("Late", 3)], facts, new Set(["Mine"]), 50);
    expect(got.map((g) => [g.name, g.level, g.for])).toEqual([["Soon", 52, null], ["Link", 55, "Soon"]]);
  });
  test("standing counts only what at least half of the builds have", () => {
    expect(standing(mostNodes(new Map([[1, 1], [2, 0.5], [3, 0.4]])), new Set([2, 3]))).toEqual({ have: 1, of: 2 });
    expect(mostSkills([pick("A", 2), pick("B", 1)], 4)).toEqual(["A"]);
  });
  test("a release is newer by its numbers, not its letters", () => {
    expect(newer("1.10.0", "1.9.9")).toBe(true);
    expect(newer("1.1.0", "1.1")).toBe(false);
    expect(newer("1.0.9", "1.1.0")).toBe(false);
  });
});

describe("sockets", () => {
  test("open ones come first, and a gem past them shows as planned in a locked one", () => {
    expect(row(["A"], 3).map((s) => [s.nth, s.gem ?? null, s.locked])).toEqual([[1, "A", false], [2, null, false], [3, null, false], [4, null, true], [5, null, true]]);
    expect(row(["A", "B", "C"], 2)[2]).toMatchObject({ gem: "C", locked: true });
  });
  test("each locked one names what opens it", () => {
    expect([3, 4, 5].map(opener)).toEqual(["Lesser Jeweller's Orb", "Greater Jeweller's Orb", "Perfect Jeweller's Orb"]);
    expect(cutWith(1)).toBeGreaterThanOrEqual(1);
  });
  test("numbered slots belong together", () => {
    expect(family("Ring 2")).toBe(family("Ring 1"));
    expect(family("Helmet")).toBe("Helmet");
  });
});

describe("the game's file", () => {
  test("what the character has is for level 1, the rest follows a point at a time", () => {
    const nodes = new Map([0, 1, 2, 3, 4].map((id) => [id, { id, kind: id ? "normal" : "classStart", asc: null, links: [id - 1, id + 1].filter((x) => x >= 0 && x < 5) }]));
    const got = nodeLevels([1, 2, 3, 4], nodes as never, new Set([1, 2]), 50);
    expect(got.map(([id]) => id)).toEqual([1, 2, 3, 4]);
    expect(got.slice(0, 2).map(([, l]) => l)).toEqual([1, 1]);
    for (const [i, [, l]] of got.entries()) if (i > 1) expect(pointsAt(l)).toBeGreaterThanOrEqual(i + 1);
    expect(nodeLevels([1, 2, 3, 4], nodes as never, new Set(), 2).every(([, l]) => l <= 2)).toBe(true);
  });
});
