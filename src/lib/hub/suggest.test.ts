import assert from "node:assert/strict";
import { test } from "node:test";
import { short } from "./fight";
import { blendSkills, heatAt, led } from "./levels";
import { aiName, aiOf, aiUnder, behind, nextAi } from "./versions";
import { arranged, dropped } from "./order";
import { mustHaves } from "./steps";
import { net } from "./swaps";
import { bestSupportWhy, browseWhy, closerWhy, itemWhy, mainWhy, mustWhy, passiveWhy, spiritLeftOut, spiritWhy, supportLeftOut, supportWhy } from "./why";

test("a gem that only changed sockets is not a swap", () => {
  const s = (gemIndex: number, fromName: string, name: string) => ({ groupIndex: 1, gemIndex, fromName, to: { name } });
  const join = (a: ReturnType<typeof s>, b: ReturnType<typeof s>) => ({ ...b, to: a.to });
  assert.deepEqual(net([s(2, "Close Combat", "Heavy Swing"), s(4, "Momentum", "Close Combat")], join), [s(4, "Momentum", "Heavy Swing")]);
  assert.deepEqual(net([s(2, "A", "B"), s(3, "B", "A")], join), []);
  assert.deepEqual(net([s(2, "A", "B"), s(3, "C", "D")], join), [s(2, "A", "B"), s(3, "C", "D")]);
  assert.deepEqual(net([s(2, "A", "B"), s(3, "C", "A"), s(4, "D", "C")], join), [s(4, "D", "B")]);
});

test("a dropped skill takes the place it is dropped on, up or down", () => {
  const all = ["A", "B", "C", "D"];
  assert.deepEqual(dropped(all, [], "D", "B"), ["A", "D", "B", "C"]);
  assert.deepEqual(dropped(all, [], "A", "C"), ["B", "C", "A", "D"]);
  assert.deepEqual(dropped(all, [], "B", "B"), all);
  assert.deepEqual(dropped(all, [], "X", "B"), all);
});

test("the order holds for skills another list does not have, and new ones come last", () => {
  const kept = dropped(["A", "B", "C"], [], "C", "A");
  assert.deepEqual(kept, ["C", "A", "B"]);
  assert.deepEqual(arranged(["A", "New", "C"], (x) => x, kept), ["C", "A", "New"]);
  // B is not in this list, and stays where it was for the list that has it.
  assert.deepEqual(dropped(["C", "A", "New"], kept, "New", "C"), ["New", "C", "A", "B"]);
  assert.deepEqual(arranged(["Z", "Y"], (x) => x, []), ["Z", "Y"]);
});

test("all levels of a support count as one, under the name most builds use", () => {
  const kin = (s: string) => s.replace(/ I+$/, "");
  const build = (id: number, link: string, rank = 1) => ({ id, rank, skills: [{ name: "Eviscerate", links: [link] }] }) as Parameters<typeof blendSkills>[0][number];
  const builds = [build(1, "Rage II"), build(2, "Rage III"), build(3, "Rage III")];
  assert.deepEqual(blendSkills(builds, kin)[0]!.links, [{ name: "Rage III", by: [1, 2, 3], weight: 3 }]);
  assert.deepEqual(blendSkills(builds)[0]!.links.map((l) => [l.name, l.by.length]), [["Rage III", 2], ["Rage II", 1]]);
});

test("stars move the order and never the count", () => {
  const run = (id: number, rank: number, name: string) => ({ id, rank, skills: [{ name, links: [] }] }) as Parameters<typeof blendSkills>[0][number];
  const found = blendSkills([run(1, 1, "Cyclone"), run(2, 1, "Cyclone"), run(3, 5, "Skewer")]);
  assert.deepEqual(found.map((s) => [s.name, s.by.length, s.weight]), [["Skewer", 1, 5], ["Cyclone", 2, 2]]);
  const item = (name: string) => ({ slot: "Belt", name, base: "Belt", rarity: "UNIQUE", text: "" });
  const geared = (id: number, rank: number, names: string[]) => ({ id, rank, label: "", level: 90, nodes: [], skills: [], stages: [], items: names.map(item) }) as unknown as Parameters<typeof mustHaves>[0][number];
  const { items } = mustHaves([geared(1, 1, ["Plain"]), geared(2, 1, ["Plain"]), geared(3, 1, ["Plain", "Starred"]), geared(4, 5, ["Starred"])], null);
  assert.deepEqual(items.map((i) => [i.name, i.by.length]), [["Starred", 2], ["Plain", 3]]);
  assert.deepEqual([heatAt(1, [1, 1]), heatAt(0.5, [1, 1]), heatAt(1, [1])], [1, 0, 1]);
});

test("a group a guide starts with a support is named after its skill", () => {
  const support = (n: string) => n.startsWith("S");
  const s = (name: string, links: string[]) => ({ name, links }) as Parameters<typeof led>[0][number];
  assert.deepEqual(led([s("S1", ["Cyclone", "S2"]), s("Leap", ["S1"]), s("S3", ["S4"])], support), [s("Cyclone", ["S1", "S2"]), s("Leap", ["S1"])]);
});

test("PoB's questions become names", () => {
  assert.deepEqual(["Is the enemy ^xADAA47Shocked?", "Do you use Power Charges?", "Are you on Consecrated Ground?", "Currently Shapeshifted?", "Have you been Stunned Recently?", "Infusion consumed recently?"].map(short), ["Shocked", "Power Charges", "Consecrated Ground", "Shapeshifted", "Stunned Recently", "Infusion consumed recently"]);
});

test("the reasons say what was measured, and own up when builds disagree", () => {
  const a = { name: "A", path: [1, 2], builds: 3, total: 4, damage: 0.08, defence: null, worth: 0.04, stats: ["8% more"] };
  const b = { ...a, name: "B", path: [3], builds: 1, damage: 0.02, worth: 0.02 };
  assert.equal(passiveWhy(a, [a, b]), "It gives 8% more. On your build that comes to +8% damage for 2 points, counting the passives on the way. It comes before B (+2% damage for 1 point) because you get more for each point. 3 of the 4 builds you watch take it, so it is a proven pick.");
  assert.ok(passiveWhy(b, [a, b]).includes("A does more with each point"));
  const swap = { skill: "Eviscerate", out: "Brutality II", into: "Rage II", gain: 0.12, others: [{ name: "Rage II", gain: 0.12 }, { name: "Chain", gain: 0.05 }], of: 4, uncut: "Uncut Support Gem (Level 2)" };
  assert.equal(supportWhy({ ...swap, users: 2 }), "In this socket Rage II gives Eviscerate 12% more damage than Brutality II. The next best was Chain with 5%. 2 of the 4 builds you watch use it. You need an Uncut Support Gem (Level 2).");
  assert.ok(supportWhy({ ...swap, users: 0, of: 0 }).includes("no builds ticked"));
  assert.equal(supportLeftOut({ out: "Brutality II", name: "Heavy Swing", gain: 0.197, of: 7, who: "builds that run Leap", about: "More damage,\n less speed" }), "On paper it gives 20% more damage than Brutality II, but none of the 7 builds that run Leap use it, so your Brutality II stays. That mostly means a catch the damage number doesn't show. What it does: More damage, less speed.");
  assert.ok(mainWhy({ name: "Rending Dash", damage: 68 }, { name: "Eviscerate", damage: 727 }).startsWith("Eviscerate does 727 damage a second and Rending Dash only 68"));
  assert.ok(bestSupportWhy("Leap", [{ name: "X", gain: 0, by: 1 }], 2).includes("None of the supports"));
  assert.ok(browseWhy("Leap", [{ name: "X", gain: 0.3, by: 0 }, { name: "Y", gain: 0.1, by: 3 }], 4).includes("The best one they do use is Y with 10%"));
  assert.equal(browseWhy("Leap", [{ name: "X", gain: 0, by: 0 }], 4), "");
});

test("spirit, gear and goals give their price as well", () => {
  assert.equal(spiritWhy({ name: "Herald", damage: 0.1, defence: -0.02, left: 5, users: 1, of: 1 }), "You had spirit doing nothing, and Herald turns it into +10% damage and -2% toughness. That leaves 5 spirit.");
  assert.equal(spiritLeftOut({ name: "Herald", damage: 0, defence: 0, left: -20 }), "It needs 20 more spirit than you have.");
  const up = { label: "Damage", text: "+10%", good: true };
  const down = { label: "Life", text: "-50", good: false };
  assert.equal(itemWhy({ mine: "Old", best: "New", moves: [up, down], verdict: "worse", needs: ["level 60"] }), "New beats Old. It gives you +10% damage. You give up -50 life. You can't wear it yet: it needs level 60.");
  assert.equal(itemWhy({ mine: "Old", best: "New", moves: [down], verdict: "better" }), "Keep Old. The best of theirs, New, would cost you -50 life.");
  const near = { text: "Near", adds: 5, cost: 1 };
  const far = { text: "Far", adds: 8, cost: 4 };
  assert.equal(closerWhy(near, [near, far], 20, "%"), "It covers 25% of what is missing. You get 5% for each point. That is the most for each point nearby; Far gives 2%.");
  assert.ok(closerWhy(far, [near, far], 8, "%").includes("It gets you there by itself."));
  assert.ok(mustWhy({ name: "N", by: 3, of: 4, moves: [down] }).includes("isn't for you as you are now"));
});

test("AI versions belong to the version they came from", () => {
  const plan = (name: string, project: string | null = "Bleed") => ({ name, project, owner: "Me", path: `${project}/${name}`, modified: 0 });
  const [one, two] = [plan("Version 1"), plan("Version 2")];
  const all = [plan("Version 1 (AI enhanced 3)"), one, plan("Version 1 (AI enhanced)"), two, plan("Version 2 (AI enhanced 2)"), plan("Version 1 (AI enhanced 9)", "Other"), plan("Gone (AI enhanced)")];
  assert.deepEqual(aiUnder(one, all).map((p) => aiOf(p.name)!.n), [1, 3]);
  assert.deepEqual(aiUnder(two, all).map((p) => p.name), ["Version 2 (AI enhanced 2)"]);
  assert.deepEqual([nextAi(one, all), nextAi(two, all), nextAi(plan("New"), all)], [4, 3, 1]);
  assert.equal(behind(all[0]!, all), one);
  assert.equal(behind(all.at(-1)!, all), null);
  assert.deepEqual([aiName("A", 1), aiName("A", 2), aiOf("Version 2")], ["A (AI enhanced)", "A (AI enhanced 2)", null]);
});
