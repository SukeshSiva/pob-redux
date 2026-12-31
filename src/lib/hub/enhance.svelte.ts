import { engine } from "$lib/engine.svelte";
import { build } from "$lib/state/build.svelte";
import { loadTree } from "$lib/tree/load";
import { ENHANCED, hub, message, moves, same, type Move, type Numbers } from "./hub.svelte";
import { rankNext } from "./next.svelte";
import type { Plan } from "./types";

export type Reason = { what: string; why: string; moves: Move[] };
export type Report = { at: number; from: string; total: Move[]; reasons: Reason[] };
const KEY = "pob-redux:hub-enhanced";
const STATS = ["CombinedDPS", "TotalEHP", "Life", "EnergyShield", "Mana", "FireResist", "ColdResist", "LightningResist", "ChaosResist", "EffectiveMovementSpeedMod"];

/** Builds a second version of a plan by trying changes on it and keeping only the ones that measure better. */
class Enhance {
  step = $state<string | null>(null);
  reports = $state<Record<string, Report>>({});
  private stopped = false;

  constructor() {
    try {
      this.reports = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    } catch {}
  }

  private key = (p: Plan) => [hub.owner, p.project, p.name].filter(Boolean).join("/");
  readonly report = $derived(hub.base ? (this.reports[this.key(hub.base)] ?? null) : null);
  readonly stale = $derived(!!this.report && !!hub.base && hub.base.modified > this.report.at);

  private async numbers(): Promise<Numbers & { spirit: number }> {
    const [s, sum] = await Promise.all([engine.getOverviewStats(STATS), engine.buildSummary()]);
    return { ...(s.stats as Numbers), SpiritUnreserved: sum.spiritUnreserved, spirit: sum.spiritUnreserved };
  }

  stop = () => {
    this.stopped = true;
    void engine.skillOptCancel().catch(() => {});
  };

  /** Shows the hand-made plan or its enhanced copy, saving the one that was open. */
  async flip(to: "mine" | "enhanced") {
    if (this.step) return;
    const base = hub.base;
    if (!base || !(await hub.settle())) return;
    await hub.reloadPlans();
    if (to === "mine") await hub.load(base.path);
    else if (hub.twin && this.report) await hub.load(hub.twin.path);
    else await this.make();
  }

  /** A build made from the character as it is now, then improved: for coming in at any point of the game. */
  async improveNow() {
    const c = hub.character;
    if (!c || this.step || hub.busy) return;
    if (await hub.create(hub.nextName(`Better at level ${c.level}`), "character")) await this.make();
  }

  async make() {
    const base = hub.base;
    if (!base || this.step || hub.busy) return;
    if (!(await hub.settle())) return;
    this.stopped = false;
    this.step = "Copying your build";
    const undo = build.trackOptimiser(this.stop);
    try {
      if (hub.enhanced || !same(base.path, hub.file)) if (!(await hub.load(base.path))) return;
      if (hub.twin) {
        await hub.call("remove_plan", { path: hub.twin.path });
        await hub.reloadPlans();
      }
      const name = base.name + ENHANCED;
      if (!(await hub.create(name, "open"))) return;
      const first = await this.numbers();
      const reasons: Reason[] = [];
      await this.supports(reasons);
      if (!this.stopped) await this.spirit(reasons);
      if (!this.stopped) await this.passives(reasons);
      const last = await this.numbers();
      await build.save();
      await hub.reloadPlans();
      this.reports = { ...this.reports, [this.key(base)]: { at: Date.now(), from: base.name, total: moves(first, last), reasons } };
      localStorage.setItem(KEY, JSON.stringify(this.reports));
    } catch (e) {
      hub.problems = [message(e)];
    } finally {
      undo();
      this.step = null;
    }
  }

  private async supports(reasons: Reason[]) {
    const main = build.info?.mainSocketGroup;
    if (!main) return;
    this.step = "Testing support gems on your main skill";
    // Lineage supports are rare drops, so they are left out of a plan you should be able to follow today.
    let s = await engine.skillOptStart({ groups: [main], metric: "CombinedDPS", supportTypes: "NORMAL", preserveUtility: true, minGainPct: 2, passes: 1, topK: 3 });
    while (!s.done && !this.stopped) {
      s = await engine.skillOptStep(200);
      this.step = `Testing support gems on your main skill (${s.progress.done} of ${s.progress.total})`;
    }
    if (this.stopped || s.cancelled) return;
    for (const swap of (await engine.skillOptResult()).swaps) {
      const before = await this.numbers();
      const done = await hub.edit(`${swap.fromName} to ${swap.to.name}`, () =>
        engine.applySkillSwaps([{ groupIndex: swap.groupIndex, gemIndex: swap.gemIndex, gemId: swap.to.gemId, level: swap.to.level, quality: swap.to.quality }]),
      );
      if (done === undefined) continue;
      const cut = hub.facts[swap.to.name];
      const users = hub.shown.filter((b) => b.snap.skills.some((k) => k.links.includes(swap.to.name))).length;
      reasons.push({
        what: `${swap.groupLabel}: ${swap.fromName} out, ${swap.to.name} in`,
        why: [cut?.uncut ? `Needs an ${cut.uncut}` : "", users ? `${users} of ${hub.shown.length} watched builds use it` : "Best of every support that fits your level"].filter(Boolean).join(". "),
        moves: moves(before, await this.numbers()),
      });
    }
  }

  /** Persistent buffs the watchlist runs and this build does not, as long as the spirit is there and nothing gets worse. */
  private async spirit(reasons: Reason[]) {
    const have = new Set((build.skills?.socketGroups ?? []).flatMap((g) => g.gems.map((x) => x.nameSpec ?? x.name)));
    const level = build.info?.level ?? 1;
    const wanted = hub.skills.filter((s) => hub.facts[s.name]?.kind === "spirit" && !have.has(s.name) && hub.facts[s.name]!.level <= level).slice(0, 6);
    for (const s of wanted) {
      if (this.stopped) return;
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
      const worth = d("CombinedDPS") + d("TotalEHP");
      if (after.spirit < 0 || worth < 0.01) {
        await hub.edit(`Took ${s.name} back out`, () => engine.removeSocketGroup(made));
        continue;
      }
      reasons.push({ what: `Added ${s.name}`, why: `${s.by.length} of ${hub.shown.length} watched builds run it and you have the spirit for it. ${fact.uncut ? `Needs an ${fact.uncut}` : ""}`, moves: moves(before, after) });
    }
  }

  private async passives(reasons: Reason[]) {
    if (!build.tree) return;
    const { model } = await loadTree(build.tree.treeVersion);
    for (let n = 0; n < 12 && !this.stopped; n++) {
      if (!hub.spare) return;
      const { main: left, ascendancy: ascLeft } = hub.spare;
      if (left <= 0 && ascLeft <= 0) return;
      this.step = `Spending spare points (${Math.max(0, left)} left)`;
      const pick = (await rankNext(model, 24)).find((p) => p.path.length <= (model.nodes.get(p.id)?.asc ? ascLeft : left) && (p.damage ?? 0) + (p.defence ?? 0) > 0.002);
      if (!pick) return;
      const before = await this.numbers();
      if ((await hub.takePath(`Took ${pick.name}`, pick.path)) === undefined) return;
      reasons.push({ what: `Took ${pick.name} (${pick.path.length} ${pick.path.length === 1 ? "point" : "points"})`, why: `Best gain per point left. ${pick.builds} of ${pick.total} watched builds take it.`, moves: moves(before, await this.numbers()) });
    }
  }
}

export const enhance = new Enhance();
