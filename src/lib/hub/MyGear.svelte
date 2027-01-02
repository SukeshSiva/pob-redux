<script lang="ts">
  import { readText } from "@tauri-apps/plugin-clipboard-manager";
  import Icon from "$lib/components/Icon.svelte";
  import { engine } from "$lib/engine.svelte";
  import { build } from "$lib/state/build.svelte";
  import { overviewData as data } from "$lib/overview/data.svelte";
  import { stripPobText } from "$lib/pobtext";
  import { canDrop, itemDrag } from "$lib/item-drag.svelte";
  import { bench } from "./bench.svelte";
  import { hub } from "./hub.svelte";
  import { card } from "./card.svelte";
  import { tip } from "./tip.svelte";

  data.use("gear");
  const ORDER = ["Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots", "Belt", "Amulet", "Ring 1", "Ring 2", "Ring 3", "Flask 1", "Flask 2", "Charm 1", "Charm 2", "Charm 3"];
  const slots = $derived(data.slots.filter((s) => ORDER.includes(s.slot) && s.shown).sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot)));
  const drag = $derived(itemDrag.current);
  let error = $state<string | null>(null);

  async function paste() {
    error = null;
    const text = (await readText().catch(() => "")).trim();
    if (!/rarity:/i.test(text)) {
      error = "Copy an item first: hover it in the game and press Ctrl+C, then press this again.";
      return;
    }
    await hub.edit("Put on a copied item", () => engine.equipItemRaw(text));
  }
</script>

<h4>Gear</h4>
<div class="list">
  {#each slots as s (s.slot)}
    {const item = $derived(data.items.find((i) => i.id === s.itemId))}
    <div class={["row", { takes: !!drag && canDrop(drag, `gear:${s.slot}`), over: drag?.over === `gear:${s.slot}` && canDrop(drag, drag.over) }]} data-drop-slot={`gear:${s.slot}`}>
      <small>{s.label ?? s.slot}</small>
      {#if item}
        <button class={["link name grab", (item.rarity ?? "").toLowerCase()]} onclick={() => card.open({ name: stripPobText(item.title ?? item.name).split(",")[0]!, base: item.baseName ?? null, unique: item.rarity === "UNIQUE", slot: s.slot, itemId: item.id })} onpointerdown={(e) => bench.dragItem(e, { name: item.title ?? item.name, base: item.baseName, rarity: item.rarity, slot: s.slot }, (to) => void hub.edit(`Moved ${stripPobText(item.title ?? item.name)}`, () => engine.moveItem(item.id, to, s.slot, false)), () => void hub.edit(`Took off ${stripPobText(item.title ?? item.name)}`, () => engine.equipItem(s.slot, 0)))} onmouseenter={(e) => tip.show(e, () => engine.itemTooltip({ itemId: item.id, slotName: s.slot }))} onmouseleave={tip.hide}>{stripPobText(item.title ?? item.name)}</button>
        <button class="x" title="Take off" aria-label={`Take off ${s.slot}`} disabled={build.busy > 0} onclick={() => hub.edit(`Took off ${stripPobText(item.title ?? item.name)}`, () => engine.equipItem(s.slot, 0))}><Icon name="x" size={11} /></button>
      {:else}<span class="dim name">Empty</span>{/if}
      <button class="x" title={`Browse for ${s.label ?? s.slot}`} aria-label={`Browse for ${s.label ?? s.slot}`} onclick={() => bench.browseItems(s.slot)}><Icon name={item ? "arrows-clockwise" : "plus"} size={11} /></button>
    </div>
  {/each}
</div>
<button class="btn sm" disabled={build.busy > 0} title="Hover an item in the game, press Ctrl+C, then click here" onclick={paste}><Icon name="plus" size={12} /> Paste an item from the game</button>
{#if error}<p class="down">{error}</p>{/if}

<style>
  h4 {
    margin: 6px 0 0;
    font-size: var(--fs-sm);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 28px;
    border-bottom: 1px solid var(--line-0);
    font-size: var(--fs-sm);
  }
  small {
    flex: none;
    width: 78px;
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  .takes {
    outline: 1px dashed var(--ok);
    outline-offset: -1px;
  }
  .over {
    background: var(--bg-3);
  }
  .grab {
    cursor: grab;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rare {
    color: var(--c-rare);
  }
  .magic {
    color: var(--c-magic, #8a8aff);
  }
  .unique,
  .relic {
    color: var(--c-unique);
  }
  .x {
    border: 0;
    background: transparent;
    color: var(--fg-3);
    cursor: var(--cursor-pointer, pointer);
  }
  .down {
    margin: 0;
    color: var(--bad);
    font-size: var(--fs-sm);
  }
</style>
