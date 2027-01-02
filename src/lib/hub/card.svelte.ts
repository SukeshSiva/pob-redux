import { engine, type ItemPreview, type Tooltip } from "$lib/engine.svelte";
import { message } from "./hub.svelte";
import { tip } from "./tip.svelte";

/** `itemId` for one the open build has; `text` when its full text is known. A name and a base are enough for the rest. */
export type CardItem = { name: string; base: string | null; unique: boolean; slot?: string; itemId?: number; text?: string };

/** The item card that opens on a click, the same one wherever an item is named. */
class Card {
  item = $state.raw<CardItem | null>(null);
  tip = $state.raw<Tooltip | null>(null);
  /** The text it can be tried on with. */
  raw = $state.raw<string | null>(null);
  gain = $state.raw<ItemPreview | null>(null);
  busy = $state(false);
  error = $state<string | null>(null);
  private seq = 0;

  close = () => {
    this.seq++;
    this.item = null;
  };
  async open(item: CardItem) {
    tip.hide();
    const seq = ++this.seq;
    const live = () => seq === this.seq;
    [this.item, this.tip, this.raw, this.gain, this.error, this.busy] = [item, null, null, null, null, true];
    try {
      const raw = item.itemId === undefined ? (item.text ?? (await this.find(item))) : null;
      const tip = await engine.itemTooltip(raw === null ? { itemId: item.itemId, slotName: item.slot } : { raw, statDifferences: false });
      if (!live()) return;
      [this.raw, this.tip] = [raw, tip];
      // A bare base has nothing to measure, and a jewel has no slot of its own.
      if (raw && (item.unique || item.text) && !/^Jewel/.test(item.slot ?? "")) {
        const gain = await engine.previewItem(raw).catch(() => null);
        if (live()) this.gain = gain;
      }
    } catch (e) {
      if (live()) this.error = message(e);
    } finally {
      if (live()) this.busy = false;
    }
  }
  private async find(item: CardItem): Promise<string> {
    if (item.unique) {
      const { items } = await engine.itemDbList({ db: "unique", query: item.name, limit: 50 });
      const hit = items.find((r) => r.name.split(",")[0]!.trim() === item.name);
      if (hit) return (await engine.itemDbRaw("unique", hit.name)).raw;
    }
    if (!item.base) throw new Error("The guide only gives this item a name, so there is nothing more to show.");
    return item.unique ? `Rarity: UNIQUE\n${item.name}\n${item.base}` : `Rarity: NORMAL\n${item.base}`;
  }
}
export const card = new Card();
