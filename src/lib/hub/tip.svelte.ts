import { engine, type Tooltip } from "$lib/engine.svelte";
import { gemArtNames, skillArtUrls } from "$lib/item-art";
import { game } from "$lib/state/game.svelte";
import { hub } from "./hub.svelte";

type Anchor = { left: number; right: number; top: number; bottom: number };

/** One hover card for every gem and item on the hub's screens. */
class HubTip {
  tip = $state.raw<Tooltip | null>(null);
  anchor = $state.raw<Anchor | null>(null);
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  show(e: MouseEvent | FocusEvent, load: () => Promise<Tooltip>) {
    const seq = ++this.seq;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      const tip = await load().catch(() => null);
      if (seq !== this.seq || !tip) return;
      this.anchor = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      this.tip = tip;
    }, 120);
  }
  gem(e: MouseEvent | FocusEvent, name: string, group?: number) {
    const fact = hub.facts[name];
    if (fact) this.show(e, () => engine.gemTooltipById(fact.gemId, group));
  }
  item(e: MouseEvent | FocusEvent, text: string, slot?: string) {
    this.show(e, () => engine.itemTooltip({ raw: text, slotName: slot }));
  }
  hide = () => {
    this.seq++;
    clearTimeout(this.timer);
    this.tip = null;
  };
}
export const tip = new HubTip();

/** Gem icons by name, fetched as screens ask for them. */
class GemArt {
  urls = $state<Record<string, string>>({});
  private asked = new Set<string>();

  want(names: string[]) {
    const g = game.current;
    const fresh = [...new Set(names)].filter((n) => !this.asked.has(`${g}:${n}`));
    if (!fresh.length) return;
    for (const n of fresh) this.asked.add(`${g}:${n}`);
    const keys = new Map(fresh.map((n) => [n, gemArtNames(g, { name: n, nameSpec: n, support: ["support", "lineage"].includes(hub.facts[n]?.kind ?? "") })]));
    skillArtUrls(g, [...keys.values()].flat())
      .then((urls) => {
        const found = Object.fromEntries([...keys].flatMap(([n, k]) => (k.map((x) => urls[x]).find(Boolean) ? [[n, k.map((x) => urls[x]).find(Boolean)!]] : [])));
        this.urls = { ...this.urls, ...found };
      })
      .catch(() => fresh.forEach((n) => this.asked.delete(`${g}:${n}`)));
  }
}
export const gemArt = new GemArt();
