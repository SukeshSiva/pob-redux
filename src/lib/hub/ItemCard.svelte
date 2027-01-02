<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import ItemIcon from "$lib/components/ItemIcon.svelte";
  import PobText from "$lib/components/PobText.svelte";
  import { engine } from "$lib/engine.svelte";
  import { build } from "$lib/state/build.svelte";
  import { game } from "$lib/state/game.svelte";
  import { bench } from "./bench.svelte";
  import { card } from "./card.svelte";
  import { deltaMoves } from "./gear.svelte";
  import { hub, message } from "./hub.svelte";
  import Moves from "./Moves.svelte";
  import { picks } from "./picks.svelte";
  import { shop } from "./shop";
  import { family } from "./sockets";

  const i = $derived(card.item);
  const loot = $derived(i?.base ? { key: `${i.unique ? "u" : "b"}:${i.unique ? i.name : i.base}`, name: i.unique ? i.name : i.base, base: i.base, unique: i.unique } : null);
  const goal = $derived(i && { name: i.unique ? i.name : (i.base ?? i.name), base: i.base ?? "", slot: family(i.slot ?? ""), unique: i.unique, by: [], text: card.raw ?? undefined });
  const jewel = $derived(/^Jewel/.test(i?.slot ?? ""));
  let trading = $state(false);
  let box = $state<HTMLElement | null>(null);
  $effect(() => box?.focus());
  $effect(() => {
    void build.view;
    card.close();
  });
  async function trade() {
    if (!i) return;
    trading = true;
    try {
      const raw = card.raw ?? (i.itemId === undefined ? "" : (await engine.itemRaw(i.itemId)).raw);
      await shop(raw, card.gain?.slot ?? i.slot ?? "", i.unique);
    } catch (e) {
      card.error = message(e);
    } finally {
      trading = false;
    }
  }
  async function wear() {
    const [item, raw] = [i, card.raw];
    if (!item || !raw) return;
    card.close();
    await hub.edit(`Tried on ${item.name}`, () => engine.equipItemRaw(raw));
  }
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && i && card.close()} />

{#if i}
  <div class="veil" role="presentation" onclick={(e) => e.target === e.currentTarget && card.close()}>
    <div class="card" role="dialog" aria-modal="true" aria-label={i.name} tabindex="-1" bind:this={box}>
      <header>
        <span class="art"><ItemIcon item={{ game: game.current, name: i.name, baseName: i.base, rarity: i.unique ? "UNIQUE" : "RARE" }} /></span>
        <div><b class={{ unique: i.unique }}>{i.name}</b>{#if i.base && i.base !== i.name}<small>{i.base}</small>{/if}{#if i.slot}<small>{family(i.slot)}</small>{/if}</div>
        <button class="btn sm ghost icon" aria-label="Close" title="Close" onclick={card.close}><Icon name="x" size={13} /></button>
      </header>
      {#if card.gain}<div class="gain"><small>On your build</small><Moves list={deltaMoves(card.gain)} most={6} />{#if card.gain.requirementsShort.length}<small class="warn">Needs {card.gain.requirementsShort.join(", ")}</small>{/if}</div>{/if}
      <div class="text">
        {#if card.tip}{#each card.tip.lines as l, n (n)}{#if l.sep}<hr />{:else if l.text.trim() && !l.text.includes("Ctrl+D")}<p><PobText text={l.text} /></p>{/if}{/each}
        {:else if card.busy}<p class="dim">Looking it up</p>{/if}
        {#if card.error}<p class="down" role="alert">{card.error}</p>{/if}
      </div>
      <footer>
        {#if loot}<button class={["btn sm", { on: picks.keys.has(loot.key) }]} aria-pressed={picks.keys.has(loot.key)} title="Highlights it when it drops, once you press Add to my item filter on the Loot filter list" onclick={() => picks.set([loot], !picks.keys.has(loot.key))}><Icon name={picks.keys.has(loot.key) ? "check" : "plus"} size={12} /> {picks.keys.has(loot.key) ? "In my loot picks" : "Add to loot picks"}</button>{/if}
        {#if goal}<button class={["btn sm", { on: bench.isGoal(goal) }]} aria-pressed={bench.isGoal(goal)} onclick={() => bench.setGoal(goal)}><Icon name="star-fill" size={12} /> Endgame list</button>{/if}
        {#if i.base && !jewel}<button class="btn sm" disabled={trading || card.busy} title="Opens a search for it on the official trade site" onclick={trade}>{trading ? "Opening" : "Trade"}</button>{/if}
        {#if card.raw && !jewel && (i.unique || i.text)}<button class="btn sm primary" disabled={build.busy > 0} title="Puts a copy in your plan. Undo takes it off again." onclick={wear}>Try on</button>{/if}
      </footer>
    </div>
  </div>
{/if}

<style>
  .veil {
    position: fixed;
    z-index: 60;
    inset: 0;
    display: grid;
    place-items: center;
    background: rgb(0 0 0 / 0.5);
  }
  .card {
    display: flex;
    flex-direction: column;
    width: min(480px, 92vw);
    max-height: 84vh;
    border: 1px solid var(--line-2);
    border-radius: 14px;
    outline: none;
    background: var(--bg-1);
    box-shadow: 0 20px 60px rgb(0 0 0 / 0.5);
    font-size: var(--fs-sm);
  }
  header {
    display: grid;
    grid-template-columns: 56px 1fr auto;
    align-items: center;
    gap: 14px;
    padding: 16px;
    border-bottom: 1px solid var(--line-1);
  }
  header b {
    display: block;
    font-size: var(--fs-lg);
  }
  header small {
    margin-right: 10px;
  }
  .art {
    display: grid;
    place-items: center;
    width: 56px;
    height: 64px;
    overflow: hidden;
  }
  .unique {
    color: var(--c-unique);
  }
  small {
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  .gain {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 10px;
    padding: 10px 16px;
    border-bottom: 1px solid var(--line-1);
  }
  .text {
    min-height: 60px;
    padding: 12px 16px;
    overflow-y: auto;
    line-height: 1.5;
    text-align: center;
  }
  .text p {
    margin: 0;
  }
  .text hr {
    margin: 8px 0;
    border: 0;
    border-top: 1px solid var(--line-1);
  }
  footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    padding: 12px 16px;
    border-top: 1px solid var(--line-1);
  }
  footer .on {
    border-color: var(--ok);
    color: var(--ok);
  }
  .warn {
    color: var(--warn);
  }
  .down {
    color: var(--bad);
  }
</style>
