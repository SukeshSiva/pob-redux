// @ts-expect-error bun supplies this module when it runs the tests
import { describe, expect, test } from "bun:test";
import { differences, pairShare, taste, trends } from "./diff";
import { nearby } from "./goals";
import { entries } from "./journal";
import { rolls } from "./levels";
import { readShared, shareLink } from "./share";
import { matches, targets, wishItem } from "./targets";
import { todos } from "./todo";

const skill = (name: string, ...links: string[]) => ({ name, links });
const item = (slot: string, name: string, rarity = "UNIQUE", text = "") => ({ slot, name, base: "Base", rarity, text });
const side = (nodes: number[], skills = [skill("Cyclone", "Rage I")], items = [item("Helmet", "Old Hat")], level = 20) => ({ level, nodes, skills, items, treeVersion: "1" });

describe("what changed in a build", () => {
  test("names what came and went", () => {
    const d = differences(side([1, 2]), side([2, 3], [skill("Cyclone", "Rage II"), skill("Leap", "Magnify")], [item("Helmet", "New Hat, Base")], 22))!;
    expect(d.added).toEqual(["Rage II in Cyclone", "Leap", "New Hat (helmet)"]);
    expect(d.removed).toEqual(["Rage I in Cyclone", "Old Hat (helmet)"]);
    expect([d.nodesIn, d.nodesOut, d.level]).toEqual([[3], [1], [20, 22]]);
  });
  test("says nothing when nothing did, and leaves passives of another tree alone", () => {
    expect(differences(side([1]), side([1]))).toBeNull();
    expect(differences(side([1]), { ...side([9]), treeVersion: "2" })).toBeNull();
  });
  test("a character's history is newest first, without readings that changed nothing", () => {
    const past = [1, 2, 3].map((at) => ({ at, ...side(at === 3 ? [1, 2] : [1]), treeVersion: "1", stats: [] }));
    expect(entries(past).map((e) => [e.since, e.at, e.diff.nodesIn])).toEqual([[2, 3, [2]]]);
  });
  test("a list's trends are what a good part of it moved to", () => {
    const before = taste([{ skills: [skill("A", "x")], items: [] }, { skills: [skill("A")], items: [] }]);
    const after = taste([{ skills: [skill("A", "y")], items: [item("Belt", "Headhunter, Belt")] }, { skills: [skill("A", "y")], items: [] }]);
    expect(trends(before, after)).toEqual([{ name: "y", from: 0, to: 1 }, { name: "Headhunter", from: 0, to: 0.5 }, { name: "x", from: 0.5, to: 0 }]);
  });
});

test("two trees share a colour where they agree", () => {
  expect([...pairShare({ nodes: [1, 2] }, { nodes: [2, 3] })]).toEqual([[1, 0], [2, 0.5], [3, 1]]);
});

describe("a watchlist as a link", () => {
  const list = [{ source: "https://mobalytics.gg/poe-2/builds/a", label: "Übersicht - Act 1", rank: 5 }, { source: "community:some-build", label: "B", rank: 1 }, { source: "XML", label: "Mine", rank: 1 }];
  test("comes back as it was, without builds that have no link", () => {
    const { url, count, left } = shareLink(list);
    expect([count, left]).toEqual([2, 1]);
    expect(url).not.toMatch(/\s/);
    expect(readShared(url)).toEqual(list.slice(0, 2));
  });
  test("takes nothing but links, and says when one is damaged", () => {
    expect(readShared("https://pobb.in/x")).toBeNull();
    expect(() => readShared("https://x.y/#watchlist=%%%")).toThrow("cut off");
    const bad = btoa(JSON.stringify({ v: 1, b: [["file:///C:/x", "x", 1], ["C:\\secret.xml", "y", 1], ["https://ok.example/a", 5, 9]] }));
    expect(readShared(`x#watchlist=${bad}`)).toEqual([{ source: "https://ok.example/a", label: "", rank: 1 }]);
  });
});

describe("gear targets", () => {
  test("only what an item rolled counts, not its base, runes or notes", () => {
    const text = 'Rarity: RARE\nX\nHoly Longsword\nImplicits: 2\n{enchant}{rune}{stats:{"a_+%":38}}38% increased Physical Damage\nPurifies on Killing Blow\n{desecrated}Adds 46 to 62 Fire Damage\n{rune}Bonded: +20 to Spirit\n{stats:{"b":1}}+4 to Level of all Melee Skills';
    expect(rolls(text).map((a) => a.line)).toEqual(["Adds 46 to 62 Fire Damage", "+4 to Level of all Melee Skills"]);
  });
  const rare = (life: number, more = "") => item("Gloves", "Grip", "RARE", `Rarity: RARE\nGrip\nGloves\nImplicits: 0\n+${life} to maximum Life\n${more}`);
  const found = targets([{ id: 1, rank: 1, item: rare(50, "10% increased Attack Speed") }, { id: 2, rank: 3, item: rare(90) }, { id: 3, rank: 1, item: rare(70) }], "Rarity: RARE\nX\nGloves\nImplicits: 0\n12% increased Attack Speed");
  test("are the shared affixes at a middle roll", () => {
    expect(found.map((t) => [t.line, t.value, t.by, t.have])).toEqual([["+70 to maximum Life", 70, [1, 2, 3], false], ["10% increased Attack Speed", 10, [1], true]]);
  });
  test("say how well an item fits, and make one to search for", () => {
    expect(matches(wishItem("Gloves", ["+5 to maximum Life"]), found)).toEqual({ have: 1, of: 2 });
  });
});

const node = (id: number, links: number[], kind = "normal") => [id, { id, links, kind, asc: null, hidden: false, name: `N${id}` }] as const;
const tree = new Map([node(1, [2], "classStart"), node(2, [1, 3, 5]), node(3, [2, 4]), node(4, [3], "notable"), node(5, [2], "mastery")]) as never;
test("passives nearby come with the way there", () => {
  expect(nearby(tree, new Set([2]), 1)).toEqual([[3]]);
  expect(nearby(tree, new Set([2]), 3)).toEqual([[3], [3, 4]]);
});

test("what is left to do comes in the order it opens up", () => {
  const list = todos({ guide: [[2, 1], [3, 5], [4, 6]], nodes: tree, taken: new Set([2]), gems: [{ name: "Leap", isNew: true, links: ["Rage II"] }], gear: [{ slot: "Belt", name: "Rope" }], gemLevel: (n) => (n === "Leap" ? 3 : 40) });
  expect(list.map((t) => t.text)).toEqual(["Get Leap", "Take 2 passives, up to N4", "Socket Rage II into Leap", "Belt: Rope"]);
});
