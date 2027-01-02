import { engine } from "$lib/engine.svelte";
import { build } from "$lib/state/build.svelte";
import { loadTree } from "$lib/tree/load";
import { hub, message, moves, same, type Move, type Numbers } from "./hub.svelte";
import { rankNext } from "./next.svelte";
import { versions } from "./numbers.svelte";
import type { Plan } from "./types";
import { mainWhy, passiveWhy, spiritLeftOut, spiritWhy, supportLeftOut, supportOutvoted, supportWhy } from "./why";
import { net } from "./swaps";

export type Kind = "aim" | "support" | "spirit" | "passive";
/** `gem` and `was` name what came in and what it took the place of, for their pictures. */
export type Reason = { what: string; why: string; moves: Move[]; kind?: Kind; gem?: string; was?: string };
/** `skill` is what damage was measured on; `left` is what was tried and not kept. */
export type Report = { at: number; from: string; total: Move[]; reasons: Reason[]; skill?: string; left?: { what: string; why: string; gem?: string }[]; start?: Numbers; end?: Numbers; /** The character's level when it started from that and not from your version. */ level?: number; stopped?: boolean; goal?: Goal; /** Measured against a boss of the character's level, not PoB's endgame one. */ near?: boolean };
/** What it does, in order. */
export const STAGES: { kind: Kind; name: string; about: string }[] = [
  { kind: "aim", name: "Find your main skill", about: "Measures each skill and works on the one that hits hardest" },
  { kind: "support", name: "Test support gems", about: "Swaps in supports your watched builds use and keeps the ones that do more" },
  { kind: "spirit", name: "Use spare spirit", about: "Tries the auras and buffs your watched builds run" },
  { kind: "passive", name: "Spend spare points", about: "Takes the passives that give the most for each point" },
];
/** What a run is after. Each keeps only changes that help that number. */
export type Goal = "both" | "damage" | "tough";
export const GOALS: { goal: Goal; name: string; about: string }[] = [
  { goal: "both", name: "Balanced", about: "Damage and toughness both count" },
  { goal: "damage", name: "Damage", about: "Only changes that raise your damage" },
  { goal: "tough", name: "Toughness", about: "Only changes that make you harder to kill. Your support gems stay as they are" },
];
const KEY = "pob-redux:hub-enhanced";
const GOAL = "pob-redux:hub-enhance-goal";
const STATS = ["CombinedDPS", "TotalEHP", "Life", "EnergyShield", "Mana", "FireResist", "ColdResist", "LightningResist", "ChaosResist", "EffectiveMovementSpeedMod"];

/** Builds a second version of a plan by trying changes on it and keeping only the ones that measure better. */
class Enhance {
  step = $state<string | null>(null);
  /** Where it is now: the stage, how far into it, and what it has kept so far. */
  stage = $state<Kind>("aim");
  part = $state<number | null>(null);
  kept = $state.raw<Reason[]>([]);
  reports = $state<Record<string, Report>>({});
  private stopped = false;
  goal = $state<Goal>(GOALS.find((g) => g.goal === localStorage.getItem(GOAL))?.goal ?? "both");
  setGoal(goal: Goal) {
    this.goal = goal;
    localStorage.setItem(GOAL, goal);
  }
  /** What a change is worth for the goal, as a share of what the build has. */
  private value = (g: { damage: number | null; defence: number | null }) => (this.goal === "tough" ? 0 : (g.damage ?? 0)) + (this.goal === "damage" ? 0 : (g.defence ?? 0));

  constructor() {
    try {
      this.reports = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    } catch {}
  }

  private key = (p: Plan) => [hub.owner, p.project, p.name].filter(Boolean).join("/");
  // Before a version could have several, its one report was kept under the version's own name.
  reportOf = (p: Plan): Report | null => this.reports[this.key(p)] ?? (p.name.endsWith(" (AI enhanced)") ? (this.reports[this.key({ ...p, name: p.name.slice(0, -14) })] ?? null) : null);
  /** What an AI version has over the version it came from: as measured now, else as noted when it was made. */
  gained(a: Plan, base: Plan | null | undefined): Move[] {
    const [from, to] = [base && versions.of(base), versions.of(a)];
    if (from?.Life && to?.Life) return moves(from, to).filter((m) => ["Damage", "Toughness", "Life"].includes(m.label));
    const r = this.reportOf(a);
    // Older notes were measured on another enemy, so their shares are off.
    return r?.near ? r.total : [];
  }
  readonly report = $derived(hub.enhanced && hub.plan ? this.reportOf(hub.plan) : null);
  readonly stale = $derived(!!this.report && !this.report.level && !!hub.base && hub.base.modified > this.report.at);

  private async numbers(): Promise<Numbers & { spirit: number }> {
    const [s, sum] = await Promise.all([engine.getOverviewStats(STATS), engine.buildSummary()]);
    return { ...(s.stats as Numbers), SpiritUnreserved: sum.spiritUnreserved, spirit: sum.spiritUnreserved };
  }

  stop = () => {
    this.stopped = true;
    void engine.skillOptCancel().catch(() => {});
  };

  /** Opens your own version or one of its AI versions, saving the one that was open. */
  async show(p: Plan) {
    if (this.step || same(p.path, hub.file) || !(await hub.settle())) return;
    await hub.load(p.path);
  }

  /** An AI version that starts from the character as it is now. It goes under the version that is open, or under a new one. */
  async improveNow() {
    const c = hub.character;
    if (!c || this.step || hub.busy || !(await hub.settle())) return;
    if (!hub.base && !(await hub.create(hub.nextName(hub.project ? "Version 1" : `${c.name} build`), "character"))) return;
    await this.make("character");
  }

  /** Makes a new AI version of the open build and leaves your own version, and the AI versions before it, as they are. */
  async make(from: "open" | "character" = "open") {
    const base = hub.base;
    if (!base || this.step || hub.busy) return;
    if (!(await hub.settle())) return;
    this.stopped = false;
    this.stage = "aim";
    this.part = null;
    this.kept = [];
    this.step = "Copying your build";
    let untrack = () => {};
    try {
      if (from === "open" && !same(base.path, hub.file) && !(await hub.load(base.path))) return;
      if (!(await hub.create(hub.nextAiName(base), from, { project: base.project }))) return;
      // Not sooner: opening the copy would ask whether to stop this very run.
      untrack = build.trackOptimiser(this.stop);
      const made = hub.plan!;
      const reasons: Reason[] = [];
      const left: NonNullable<Report["left"]> = [];
      const skill = await this.aim(reasons);
      // From here on, so that looking at another skill does not read as a gain.
      const first = await this.numbers();
      this.enter("support", reasons);
      if (this.goal !== "tough") await this.supports(skill, reasons, left);
      this.enter("spirit", reasons);
      if (!this.stopped) await this.spirit(reasons, left);
      this.enter("passive", reasons);
      if (!this.stopped) await this.passives(reasons);
      const last = await this.numbers();
      await build.save();
      await hub.reloadPlans();
      this.reports = { ...this.reports, [this.key(made)]: { at: Date.now(), from: base.name, total: moves(first, last), reasons, skill, left, start: first, end: last, level: from === "character" ? hub.character?.level : undefined, stopped: this.stopped, goal: this.goal, near: true } };
      localStorage.setItem(KEY, JSON.stringify(this.reports));
    } catch (e) {
      hub.problems = [message(e)];
    } finally {
      untrack();
      this.step = null;
      this.part = null;
    }
  }
  private enter(stage: Kind, reasons: Reason[]) {
    this.stage = stage;
    this.part = null;
    this.kept = [...reasons];
  }

  /** Measures on the skill that does the damage: a build read from the game can have a dash as its main skill. */
  private async aim(reasons: Reason[]): Promise<string> {
    this.step = "Finding the skill that does your damage";
    const { damage } = await engine.skillDamage();
    const own = hub.attacks.map((a) => ({ ...a, damage: damage.find((d) => d.index === a.index)?.damage ?? 0 }));
    const main = own.find((a) => a.main) ?? null;
    const top = [...own].sort((a, b) => b.damage - a.damage)[0];
    if (!top || top.index === main?.index || top.damage <= (main?.damage ?? 0) * 2) return main?.name ?? "";
    await hub.edit(`Damage measured on ${top.name}`, () => engine.setMainSkill(top.index));
    reasons.push({ what: `Measured on ${top.name}`, why: mainWhy(main, top), moves: [], kind: "aim", gem: top.name });
    return top.name;
  }

  private async supports(skill: string, reasons: Reason[], left: NonNullable<Report["left"]>) {
    const main = build.info?.mainSocketGroup;
    if (!main || !skill) return;
    const say = `Testing support gems on ${skill}`;
    this.step = say;
    const votes = hub.voters(skill);
    const of = votes.of.length;
    // Lineage supports are rare drops, so they are left out of a plan you should be able to follow today.
    let s = await engine.skillOptStart({ groups: [main], metric: "CombinedDPS", supportTypes: "NORMAL", preserveUtility: true, minGainPct: 2, passes: 1, topK: 3, only: hub.trusted(skill) });
    while (!s.done && !this.stopped) {
      s = await engine.skillOptStep(200);
      this.part = s.progress.total ? s.progress.done / s.progress.total : null;
      this.step = `${say} (${s.progress.done} of ${s.progress.total})`;
    }
    if (this.stopped || s.cancelled) return;
    const result = await engine.skillOptResult();
    for (const o of result.outside ?? []) left.push({ what: `${o.name} for ${o.fromName} in ${skill}`, why: supportLeftOut({ out: o.fromName, name: o.name, gain: o.pct / 100, of, who: votes.who, about: o.description }), gem: o.name });
    for (const swap of net(result.swaps, (a, b) => ({ ...b, to: a.to, alternatives: [], utilityWarning: a.utilityWarning ?? b.utilityWarning }))) {
      const before = await this.numbers();
      const done = await hub.edit(`${skill}: ${swap.to.name} in place of ${swap.fromName}`, () =>
        engine.applySkillSwaps([{ groupIndex: swap.groupIndex, gemIndex: swap.gemIndex, gemId: swap.to.gemId, level: swap.to.level, quality: swap.to.quality }]),
      );
      if (done === undefined) continue;
      const after = await this.numbers();
      const gain = ((after.CombinedDPS ?? 0) - (before.CombinedDPS ?? 0)) / (before.CombinedDPS || 1);
      const [users, kept] = [votes.users(swap.to.name).size, votes.users(swap.fromName).size];
      // Swaps were ranked one at a time, so after an earlier one this may no longer help. And a gem more builds trust is not given up for a number.
      if (gain < 0.01 || (of > 1 && users < kept)) {
        if (gain >= 0.01) left.push({ what: `${swap.to.name} for ${swap.fromName} in ${skill}`, why: supportOutvoted({ skill, out: swap.fromName, into: swap.to.name, gain, kept, users, of, who: votes.who }), gem: swap.to.name });
        await hub.edit(`${skill}: put ${swap.fromName} back`, () => engine.applySkillSwaps([{ groupIndex: swap.groupIndex, gemIndex: swap.gemIndex, gemId: swap.fromGemId!, level: swap.fromLevel, quality: swap.fromQuality }]));
        continue;
      }
      reasons.push({
        what: `${skill}, socket ${swap.gemIndex - 1}: ${swap.to.name} in place of ${swap.fromName}`,
        why: supportWhy({ skill, out: swap.fromName, into: swap.to.name, gain, others: swap.alternatives.map((a) => ({ name: a.name, gain: a.metricPct / 100 })), users, of, who: votes.who, uncut: hub.facts[swap.to.name]?.uncut ?? undefined, warning: swap.utilityWarning }),
        moves: moves(before, after),
        kind: "support",
        gem: swap.to.name,
        was: swap.fromName,
      });
      this.kept = [...reasons];
    }
  }

  /** Persistent buffs the watchlist runs and this build does not, as long as the spirit is there and nothing gets worse. */
  private async spirit(reasons: Reason[], left: NonNullable<Report["left"]>) {
    const have = new Set((build.skills?.socketGroups ?? []).flatMap((g) => g.gems.map((x) => x.nameSpec ?? x.name)));
    const level = build.info?.level ?? 1;
    const wanted = hub.skills.filter((s) => hub.facts[s.name]?.kind === "spirit" && !have.has(s.name) && hub.facts[s.name]!.level <= level).slice(0, 6);
    for (const [i, s] of wanted.entries()) {
      if (this.stopped) return;
      this.part = i / wanted.length;
      this.step = `Trying ${s.name}`;
      const before = await this.numbers();
      if (before.spirit <= 0) return;
      const fact = hub.facts[s.name]!;
      const made = await hub.edit(`Added ${s.name}`, async () => {
        const { groupIndex } = await engine.addSocketGroup();
        await engine.addGem(groupIndex, fact.gemId);
        return groupIndex;
      });
      if (made === undefined) continue;
      const after = await this.numbers();
      const d = (k: "CombinedDPS" | "TotalEHP") => ((after[k] ?? 0) - (before[k] ?? 0)) / (before[k] || 1);
      const gain = { name: s.name, damage: d("CombinedDPS"), defence: d("TotalEHP"), left: after.spirit };
      if (after.spirit < 0 || this.value(gain) < 0.01) {
        left.push({ what: s.name, why: spiritLeftOut(gain), gem: s.name });
        await hub.edit(`Took ${s.name} back out`, () => engine.removeSocketGroup(made));
        continue;
      }
      reasons.push({ what: `Added ${s.name}`, why: spiritWhy({ ...gain, users: s.by.length, of: hub.shown.length, uncut: fact.uncut ?? undefined }), moves: moves(before, after), kind: "spirit", gem: s.name });
      this.kept = [...reasons];
    }
  }

  private async passives(reasons: Reason[]) {
    if (!build.tree) return;
    const { model } = await loadTree(build.tree.treeVersion);
    const spare = hub.spare ? Math.max(1, hub.spare.main + hub.spare.ascendancy) : 1;
    for (let n = 0; n < 12 && !this.stopped; n++) {
      if (!hub.spare) return;
      const { main: left, ascendancy: ascLeft } = hub.spare;
      if (left <= 0 && ascLeft <= 0) return;
      this.part = 1 - Math.max(0, left + ascLeft) / spare;
      this.step = `Spending spare points (${Math.max(0, left)} left)`;
      const found = await rankNext(model, 24);
      const ranked = this.goal === "both" ? found : [...found].sort((a, b) => this.value(b) / b.path.length - this.value(a) / a.path.length);
      const pick = ranked.find((p) => p.path.length <= (model.nodes.get(p.id)?.asc ? ascLeft : left) && this.value(p) > 0.002);
      if (!pick) return;
      const before = await this.numbers();
      if ((await hub.takePath(`Took ${pick.name}`, pick.path)) === undefined) return;
      reasons.push({ what: `Took ${pick.name} (${pick.path.length} ${pick.path.length === 1 ? "point" : "points"})`, why: this.goal === "both" ? passiveWhy(pick, ranked.slice(ranked.indexOf(pick))) : `You asked for ${this.goal === "damage" ? "damage" : "toughness"}, and this gives the most of it for each point. ${passiveWhy(pick, [])}`, moves: moves(before, await this.numbers()), kind: "passive" });
      this.kept = [...reasons];
    }
  }
}

export const enhance = new Enhance();
