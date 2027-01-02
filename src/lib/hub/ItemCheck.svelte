<script lang="ts">
  import { engine } from "$lib/engine.svelte";
  import { build } from "$lib/state/build.svelte";
  import { copiedItems } from "$lib/state/copied-items.svelte";
  import { check, SAYS } from "./check.svelte";
  import { hub } from "./hub.svelte";
  import Moves from "./Moves.svelte";
  import { card } from "./card.svelte";
  import { tip } from "./tip.svelte";

  const r = $derived(check.last);
</script>

<section class="check">
  <div class="bar">
    <button class="btn sm primary" disabled={check.busy} title="Hover an item in the game, press Ctrl+C, then press this" onclick={() => check.paste()}>{check.busy ? "Checking" : "Check a copied item"}</button>
    <label title="While this is on, every item you copy with Ctrl+C is checked by itself, also in the small window over the game"><input type="checkbox" checked={copiedItems.watching} onchange={() => void copiedItems.toggle()} /> Check whatever I copy in the game</label>
  </div>
  {#if check.error}<p class="down" role="alert">{check.error}</p>
  {:else if r}
    <div class="result">
      <b class={r.verdict}>{SAYS[r.verdict]}</b>
      <button class="link" onclick={() => card.open({ name: r.name.split(",")[0]!, base: null, unique: /Rarity: Unique/i.test(r.text), slot: r.slot, text: r.text })} onmouseenter={(e) => tip.item(e, r.text, r.slot)} onmouseleave={tip.hide}>{r.name}</button>
      <small>{r.slot}{r.of ? `, has ${r.have} of ${r.of} affixes your watchlist goes for` : ""}{r.wanted ? ", on your endgame list" : ""}</small>
      <Moves list={r.moves} most={5} />
      {#if r.needs.length}<small class="warn">Needs {r.needs.join(", ")}</small>{/if}
      <button class="btn sm" disabled={build.busy > 0} title="Puts it in your build. Undo takes it off again." onclick={() => hub.edit(`${r.slot}: ${r.name}`, () => engine.equipItemRaw(r.text, r.slot))}>Put it on</button>
    </div>
  {/if}
</section>

<style>
  .check {
    margin: 14px 0;
    padding: 10px 12px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
    background: var(--bg-1);
  }
  .bar,
  .result {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 14px;
  }
  .result {
    margin-top: 10px;
  }
  label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  small {
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  p {
    margin: 8px 0 0;
  }
  .better {
    color: var(--ok);
  }
  .even,
  .warn {
    color: var(--warn);
  }
  .worse,
  .down {
    color: var(--bad);
  }
</style>
