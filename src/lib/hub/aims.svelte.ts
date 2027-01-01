import { engine } from "$lib/engine.svelte";
import { build } from "$lib/state/build.svelte";
import { gear } from "./gear.svelte";
import { GOALS, nearby, shownAs } from "./goals";
import { hub, message, type Move } from "./hub.svelte";

type Goal = { stat: string; want: number };
export type Closer = { text: string; adds: number; cost: string; points: number | null; moves?: Move[]; node?: { id: number; path: number[] }; item?: { text: string; slot: string; name: string } };
const KEY = "pob-redux:hub-aims";
const FIRST: Goal[] = GOALS.slice(0, 3).map((g) => ({ stat: g.stat, want: g.start }));

/** Numbers to reach, kept per character, and what would close the gap to each. */
class Goals {
  private kept = $state.raw<Record<string, Goal[]>>({});
  private now = $state.raw<Record<string, number>>({});
  open = $state<string | null>(null);
  closers = $state.raw<Closer[]>([]);
  busy = $state(false);
  private seq = 0;

  constructor() {
    try {
      this.kept = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    } catch {}
  }

  readonly list = $derived(
    (this.kept[hub.owner ?? ""] ?? FIRST).flatMap((g) => {
      const about = GOALS.find((x) => x.stat === g.stat);
      if (!about) return [];
      const have = shownAs(g.stat, this.now[g.stat] ?? 0);
      return [{ ...about, want: g.want, have, met: have >= g.want - 0.5 }];
    }),
  );
  readonly more = $derived(GOALS.filter((g) => !this.list.some((x) => x.stat === g.stat)));

  private set(next: Goal[]) {
    this.kept = { ...this.kept, [hub.owner ?? ""]: next };
    localStorage.setItem(KEY, JSON.stringify(this.kept));
  }
  private get own(): Goal[] {
    return this.list.map(({ stat, want }) => ({ stat, want }));
  }
  /** A new goal starts at what the ticked builds have in the middle, which is a better guess than any fixed number. */
  add(stat: string) {
    const seen = hub.on.map((r) => r.stats.find((s) => s.stat === stat)?.value ?? 0).filter((v) => v > 0).sort((a, b) => a - b);
    const about = GOALS.find((g) => g.stat === stat)!;
    const typical = about.unit === "" && seen.length ? seen[Math.floor((seen.length - 1) / 2)]! : about.start;
    this.set([...this.own, { stat, want: Math.round(typical) }]);
  }
  change(stat: string, want: number) {
    if (Number.isFinite(want) && want > 0) this.set(this.own.map((g) => (g.stat === stat ? { stat, want } : g)));
  }
  remove(stat: string) {
    this.set(this.own.filter((g) => g.stat !== stat));
    if (this.open === stat) this.open = null;
  }

  async read() {
    const r = await engine.getOverviewStats(GOALS.map((g) => g.stat)).catch(() => null);
    if (!r) return;
    const minion = Number((r.stats as Record<string, unknown>)["Minion.CombinedDPS"] ?? 0);
    this.now = Object.fromEntries(GOALS.map((g) => [g.stat, Number(r.stats[g.stat] ?? 0) || (g.stat === "CombinedDPS" ? minion : 0)]));
  }

  /** The build changed: what is being tried no longer counts. */
  drop() {
    this.seq++;
    this.busy = true;
  }
  async show(stat: string | null) {
    this.seq++;
    this.busy = false;
    this.open = stat;
    this.closers = [];
    if (stat) await this.close(stat);
  }
  /** Tries every passive within 4 points, and every item the ticked builds wear, for what they do to this one number. */
  async close(stat: string) {
    const seq = ++this.seq;
    this.busy = true;
    try {
      const nodes = hub.model?.version === build.tree?.treeVersion ? hub.model?.nodes : null;
      const taken = new Set(build.tree?.allocatedNodes ?? []);
      const found: Closer[] = [];
      if (nodes) {
        const paths = nearby(nodes, taken, 4);
        const gains = new Map<number, number>();
        // In small parts, so a click on the build never waits for more than one of them.
        for (let i = 0; i < paths.length; i += 30) {
          for (const g of await hub.statGains(stat, paths.slice(i, i + 30))) gains.set(g.id, g.value ?? 0);
          if (seq !== this.seq) return;
        }
        const best = paths
          .map((path) => ({ path, id: path.at(-1)!, adds: stat === "EffectiveMovementSpeedMod" ? (gains.get(path.at(-1)!) ?? 0) * 100 : (gains.get(path.at(-1)!) ?? 0) }))
          .filter((p) => p.adds > 0.01)
          .sort((a, b) => b.adds / b.path.length - a.adds / a.path.length);
        const used = new Set<number>();
        for (const b of best) {
          // A longer way through a passive already listed is the same advice twice.
          if (b.path.some((id) => used.has(id))) continue;
          b.path.forEach((id) => used.add(id));
          found.push({ text: nodes.get(b.id)!.name, adds: b.adds, cost: `${b.path.length} ${b.path.length === 1 ? "point" : "points"}`, points: b.path.length, node: { id: b.id, path: b.path } });
          if (found.length === 4) break;
        }
      }
      await gear.load();
      if (seq !== this.seq) return;
      const items = gear.rows
        .flatMap((r) => {
          const all = r.rivals.flatMap((v) => {
            const d = v.preview?.delta[stat];
            const adds = d ? shownAs(stat, d.to) - shownAs(stat, d.from) : 0;
            return adds > 0.5 && v.wearable ? [{ r, v, adds }] : [];
          });
          return all.sort((a, b) => b.adds - a.adds).slice(0, 1);
        })
        .sort((a, b) => b.adds - a.adds)
        .slice(0, 3);
      this.closers = [...found, ...items.map(({ r, v, adds }) => ({ text: v.item.name, adds, cost: `${r.label}, worn by ${v.ref.label}`, points: null, moves: v.moves, item: { text: v.item.text!, slot: r.slot, name: v.item.name } }))];
    } catch (e) {
      if (seq === this.seq) hub.problems = [message(e)];
    } finally {
      if (seq === this.seq) this.busy = false;
    }
  }
}
export const goals = new Goals();
