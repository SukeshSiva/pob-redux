import { engine, type ItemInfo, type ItemPreview, type SlotInfo } from "$lib/engine.svelte";
import { build } from "$lib/state/build.svelte";
import { targets, type Target } from "./targets";
import { hub, message, type Move, moves, type Numbers } from "./hub.svelte";
import { affixes, change, isWish, verdict, type Affix, type Verdict } from "./levels";
import type { GearUse, Reference } from "./types";

export type Rival = { ref: Reference; item: GearUse; wish: boolean; preview: ItemPreview | null; error: string | null; score: number; moves: Move[]; wearable: boolean };
export type SlotRow = {
  slot: string;
  label: string;
  mine: ItemInfo | null;
  rivals: Rival[];
  /** Mine against the best wearable rival: better, even or worse. Null when nothing could be measured. */
  verdict: Verdict | null;
  best: Rival | null;
  /** Only a rival I cannot wear yet beats mine. */
  later: boolean;
  /** Affixes at least one rival has here and mine lacks, most common first. */
  missing: { affix: Affix; by: string[]; weight: number }[];
  /** What good builds share in this slot, yours or not, to aim for. */
  wanted: Target[];
  /** The base to search with: yours, or the one most of them wear. */
  base: string;
};

const ORDER = ["Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots", "Belt", "Amulet", "Ring 1", "Ring 2", "Ring 3", "Flask 1", "Flask 2", "Charm 1", "Charm 2", "Charm 3"];
const RESISTS = ["FireResist", "ColdResist", "LightningResist", "ChaosResist"];

export { scoreOf, deltaMoves };
/** Damage and toughness count the same; a resist only counts below its cap, where it is worth the most. */
function scoreOf(p: ItemPreview): number {
  let score = change(p.delta.CombinedDPS) + change(p.delta.TotalEHP);
  for (const r of RESISTS) {
    const d = p.delta[r];
    if (d) score += (Math.min(d.to, 75) - Math.min(d.from, 75)) / 400;
  }
  return score;
}
const deltaMoves = (p: ItemPreview): Move[] => {
  const side = (k: "from" | "to") => Object.fromEntries(Object.entries(p.delta).map(([stat, d]) => [stat, d[k]])) as Numbers;
  return moves(side("from"), side("to"));
};

class Gear {
  rows = $state.raw<SlotRow[]>([]);
  busy = $state(false);
  progress = $state(0);
  private seq = 0;
  private done = "";

  private job: Promise<void> = Promise.resolve();
  /** Resolves once the rows are those of the build as it is, also when they were being measured already. */
  load(): Promise<void> {
    const key = `${build.info?.generation}:${build.rev}:${hub.watch}:${hub.on.map((r) => `${r.id}@${r.modified}*${hub.stars ? r.rank : 1}`).join()}`;
    if (this.done !== key) this.job = this.measure(key);
    return this.job;
  }
  private async measure(key: string) {
    this.done = key;
    const seq = ++this.seq;
    this.busy = true;
    this.progress = 0;
    try {
      const [{ slots }, { items }] = await Promise.all([engine.listSlots(), engine.getItems()]);
      const refs = hub.watch ? hub.on : [];
      const wanted = slots.filter((s) => ORDER.includes(s.slot) && s.shown !== false).sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot));
      const rows: SlotRow[] = [];
      for (const [i, s] of wanted.entries()) {
        rows.push(await this.row(s, items, refs));
        if (seq !== this.seq) return;
        this.progress = Math.round(((i + 1) / wanted.length) * 100);
      }
      this.rows = rows;
    } catch (e) {
      if (seq === this.seq) {
        this.done = "";
        hub.problems = [message(e)];
      }
    } finally {
      if (seq === this.seq) this.busy = false;
    }
  }

  private async row(s: SlotInfo, items: ItemInfo[], refs: Reference[]): Promise<SlotRow> {
    const mine = items.find((i) => i.id === s.itemId) ?? null;
    // Rings and charms are worn in no fixed order, so either of theirs can go in this slot.
    const kind = s.slot.replace(/ \d$/, "");
    const swaps = kind === "Ring" || kind === "Charm";
    const rivals: Rival[] = [];
    for (const ref of refs) {
      for (const item of ref.items.filter((x) => (swaps ? x.slot.replace(/ \d$/, "") === kind : x.slot === s.slot))) {
        const wish = isWish(item) || !item.text;
        let preview: ItemPreview | null = null;
        let error: string | null = null;
        // A wish has no real rolls, so its numbers would mean nothing.
        if (!/^look for|^any\b/i.test(item.name) && item.text) {
          try {
            preview = await engine.previewItem(item.text, s.slot);
          } catch (e) {
            error = message(e);
          }
        }
        rivals.push({ ref, item, wish, preview, error, score: preview ? scoreOf(preview) : 0, moves: preview ? deltaMoves(preview) : [], wearable: !!preview && !preview.requirementsShort.length });
      }
    }
    rivals.sort((a, b) => Number(!!b.preview) - Number(!!a.preview) || b.score - a.score);
    const measured = rivals.filter((r) => r.preview);
    const now = measured.filter((r) => r.wearable);
    const best = now[0] ?? measured[0] ?? null;
    const theirs = best ? verdict(best.score) : null;
    const have = new Set(affixes(mine?.raw ?? "").map((a) => a.kind));
    const missing = new Map<string, { affix: Affix; by: string[]; weight: number }>();
    for (const r of rivals.filter((x) => !["UNIQUE", "RELIC"].includes(x.item.rarity))) {
      for (const affix of affixes(r.item.text ?? "")) {
        if (have.has(affix.kind)) continue;
        const row = missing.get(affix.kind) ?? { affix, by: [], weight: 0 };
        missing.set(affix.kind, row);
        if (!row.by.includes(r.ref.label)) {
          row.by.push(r.ref.label);
          row.weight += hub.stars ? r.ref.rank : 1;
        }
      }
    }
    const bases = new Map<string, number>();
    for (const r of rivals) if (r.item.base && !r.wish) bases.set(r.item.base, (bases.get(r.item.base) ?? 0) + 1);
    const common = [...bases].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
    return {
      wanted: targets(rivals.map((r) => ({ id: r.ref.id, rank: hub.stars ? r.ref.rank : 1, item: r.item })), mine?.raw ?? ""),
      base: common || mine?.baseName || "",
      slot: s.slot,
      label: s.label ?? s.slot,
      mine,
      rivals,
      best,
      later: !!best && !best.wearable,
      verdict: theirs === "better" ? "worse" : theirs === "worse" ? "better" : theirs,
      missing: [...missing.values()].sort((a, b) => b.weight - a.weight).slice(0, 6),
    };
  }
}

export const gear = new Gear();
