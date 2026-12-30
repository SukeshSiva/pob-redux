<script lang="ts">
  import { build } from "$lib/state/build.svelte";
  import { gameLocale } from "$lib/state/game-locale.svelte";
  import { hub } from "./hub.svelte";
</script>

{#if hub.attacks.length}
  <span class="main">
    <label>Damage of <select class="select sm" disabled={build.busy > 0} value={String(hub.attacks.find((a) => a.main)?.index ?? "")} onchange={(e) => hub.setMain(Number(e.currentTarget.value))}>
      {#each hub.attacks as a (a.index)}<option value={String(a.index)}>{gameLocale.gem(a.name)}</option>{/each}
    </select></label>
    {#if hub.attacks.length > 1}<button class="btn sm ghost" disabled={build.busy > 0} title="Tries each of your skills and picks the one that hits hardest" onclick={() => hub.strongest()}>Find strongest</button>{/if}
  </span>
{/if}

<style>
  .main {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    color: var(--fg-3);
    font-size: var(--fs-sm);
  }
  .select {
    max-width: 170px;
  }
</style>
