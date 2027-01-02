<script lang="ts">
  import { build } from "$lib/state/build.svelte";
  import { gameLocale } from "$lib/state/game-locale.svelte";
  import { hub } from "./hub.svelte";
  import { formatNumber } from "$lib/i18n/format";
  const n = (v: number) => formatNumber(v, { maximumFractionDigits: 0 });
  const wrong = $derived(hub.measured.wrong ? hub.measured : null);
</script>

{#if hub.attacks.length}
  <span class="main">
    <label>Damage of <select class="select sm" disabled={build.busy > 0} value={String(hub.attacks.find((a) => a.main)?.index ?? "")} onchange={(e) => hub.setMain(Number(e.currentTarget.value))}>
      {#each hub.attacks as a (a.index)}<option value={String(a.index)}>{gameLocale.gem(a.name)}{(a.main && hub.now.CombinedDPS) || hub.power[a.index] ? `, ${n((a.main && hub.now.CombinedDPS) || hub.power[a.index]!)}` : ""}</option>{/each}
    </select></label>
    {#if hub.attacks.length > 1}<button class="btn sm ghost" disabled={build.busy > 0} title="Tries each of your skills and picks the one that hits hardest" onclick={() => hub.strongest()}>Find strongest</button>{/if}
  </span>
  {#if wrong}
    <p class="wrong">These numbers are about {gameLocale.gem(wrong.main!.name)}, which does {n(wrong.main!.damage)}. {gameLocale.gem(wrong.top!.name)} does {n(wrong.top!.damage)}, so suggestions should be about that. <button class="btn sm" disabled={build.busy > 0} onclick={() => hub.setMain(wrong.top!.index)}>Measure {gameLocale.gem(wrong.top!.name)}</button></p>
  {/if}
{/if}

<style>
  .wrong {
    margin: 0;
    padding: 8px 10px;
    border-left: 3px solid var(--warn);
    background: var(--bg-2);
    font-size: var(--fs-sm);
    line-height: 1.5;
  }
  .main {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    color: var(--fg-3);
    font-size: var(--fs-sm);
  }
  .select {
    max-width: 210px;
  }
</style>
