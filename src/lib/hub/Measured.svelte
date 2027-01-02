<script lang="ts">
  import { formatNumber } from "$lib/i18n/format";
  import { build } from "$lib/state/build.svelte";
  import { goTo } from "$lib/state/tabs.svelte";
  import { ENEMIES } from "./fight";
  import { versions } from "./numbers.svelte";

  /** Who the damage is measured against, and what the game's own panel would say, as the two are never the same number. */
  let { change = true }: { change?: boolean } = $props();
  $effect(() => {
    void build.rev;
    void build.info?.generation;
    void versions.readPanel();
  });
  const p = $derived(versions.panel);
</script>

{#if p}
  <p class="measured">
    Damage and toughness are against a level {p.level} {(ENEMIES[p.boss]?.name ?? "enemy").toLowerCase().replace("normal monsters", "normal monster")}.
    {#if p.damage}<span title="No enemy armour or resistances, the way the skill panel in the game counts. Buffs you only have while fighting can make the game show a little more or less.">The game's skill panel should say about <b class="num">{formatNumber(p.damage, { maximumFractionDigits: 0 })}</b>.</span>{/if}
    {#if change}<button class="link" onclick={() => goTo("overview")}>Change who you fight</button>{/if}
  </p>
{/if}

<style>
  .measured {
    margin: 0;
    color: var(--fg-2);
    font-size: var(--fs-sm);
    line-height: 1.5;
  }
  b {
    color: var(--fg-0);
  }
</style>
