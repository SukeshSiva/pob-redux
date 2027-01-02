import { engine } from "$lib/engine.svelte";
import { build } from "$lib/state/build.svelte";
import { hub, same, type Numbers } from "./hub.svelte";
import type { Plan } from "./types";

type Read = { at: string; boss: string; stats: Numbers; panel: number | null };
const FIELDS = ["CombinedDPS", "TotalEHP", "Life", "Minion.CombinedDPS"];

const characterFile = () => `${hub.builds}/My character/${hub.owner}.xml`;

/** The numbers of each saved version, all read fresh and against the same kind of enemy, so they can stand next to each other. */
class Versions {
  private read = $state.raw<Record<string, Read>>({});
  busy = $state(false);

  /** The open one as it is now, the others as they were saved. */
  of = (p: Plan): Numbers | null => {
    if (same(p.path, hub.file) && hub.now.Life) return hub.now;
    const r = this.read[p.path];
    // Against another enemy than the open build, it is no comparison.
    return r && r.boss === this.panel?.boss ? r.stats : null;
  };

  /** The character as last read from the game, measured against the same enemy as the open build. */
  readonly character = $derived(hub.owner ? (this.read[characterFile()] ?? null) : null);
  loadCharacter = () => this.load(hub.character && hub.owner ? [{ path: characterFile(), modified: hub.character.syncedAt }] : []);

  async load(plans: Pick<Plan, "path" | "modified">[]) {
    const boss = this.panel?.boss;
    const at = (p: Pick<Plan, "modified">) => `${p.modified}:${boss}`;
    const want = plans.filter((p) => this.read[p.path]?.at !== at(p));
    if (this.busy || !boss || !want.length) return;
    this.busy = true;
    let found: Record<string, { stats: Numbers; panel: number | null }> = {};
    try {
      found = await hub.call<Record<string, { stats: Numbers; panel: number | null }>>("measure", { paths: want.map((p) => p.path), fields: FIELDS, boss });
    } catch {
      // The switcher works without numbers.
    } finally {
      const next = { ...this.read };
      for (const p of want) {
        const f = found[p.path];
        const stats = f?.stats ?? {};
        if (!stats.CombinedDPS) stats.CombinedDPS = Number((stats as Record<string, unknown>)["Minion.CombinedDPS"] ?? 0);
        // A file that could not be read is not asked for again until it changes.
        next[p.path] = { at: at(p), boss, stats, panel: f?.panel ?? null };
      }
      this.read = next;
      this.busy = false;
    }
  }

  /** What the game's skill panel would say about the open build, and who the other numbers are measured against. */
  panel = $state.raw<{ damage: number | null; boss: string; level: number } | null>(null);
  private panelFor = "";
  async readPanel() {
    const at = `${build.info?.generation}:${build.rev}`;
    if (at === this.panelFor) return;
    this.panelFor = at;
    const found = await engine.panelDamage().catch(() => null);
    if (at === `${build.info?.generation}:${build.rev}`) this.panel = found;
    else if (this.panelFor === at) this.panelFor = "";
  }
}
export const versions = new Versions();
if (import.meta.env.DEV) Object.assign((window as unknown as { dev: object }).dev, { versions });
