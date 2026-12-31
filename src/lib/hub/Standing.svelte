<script lang="ts">
  import type { ItemInfo } from "$lib/engine.svelte";
  import { build } from "$lib/state/build.svelte";
  import { goTo } from "$lib/state/tabs.svelte";
  import { hub } from "./hub.svelte";
  import { mostNodes, mostSkills, standing } from "./progress";
  import { hasItem, mustHaves } from "./steps";

  /** How much of what most of the watchlist does at your level you already have. */
  let { items }: { items: ItemInfo[] } = $props();
  const level = $derived(build.info?.level ?? 1);
  const here = $derived(hub.atLevel(level));
  const must = $derived(mustHaves(hub.gearOf, level));
  const rows = $derived([
    { label: "Passives", view: "tree" as const, ...standing(mostNodes(here.shares), new Set(build.tree?.allocatedNodes ?? [])) },
    { label: "Skills", view: "skills" as const, ...standing(mostSkills(here.skills, here.weight), hub.myGems) },
    { label: "Gear", view: "items" as const, ...standing(must.items.map((m) => m.name), new Set(must.items.filter((m) => hasItem(items, m)).map((m) => m.name))) },
  ].filter((r) => r.of));
</script>

{#if here.builds.length > 1 && rows.length}
  <div class="standing" title="Passives and skills at least half of your ticked builds have at level {level}, and the gear they share">
    <span class="dim">How close you are at level {level}</span>
    {#each rows as r (r.label)}
      <button onclick={() => goTo(r.view)}>
        <span>{r.label}</span>
        <i class="bar"><i class={{ full: r.have === r.of }} style:width="{(r.have / r.of) * 100}%"></i></i>
        <b class="num">{r.have} of {r.of}</b>
      </button>
    {/each}
  </div>
{/if}

<style>
  .standing {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 18px;
    margin-top: 12px;
  }
  button {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 12px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-1);
    background: var(--bg-1);
    color: var(--fg-1);
    font: inherit;
    cursor: var(--cursor-pointer, pointer);
  }
  button:hover {
    background: var(--bg-hover);
  }
  .bar {
    width: 120px;
    height: 8px;
    overflow: hidden;
    border-radius: 4px;
    background: var(--bg-3);
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--warn);
  }
  .bar .full {
    background: var(--ok);
  }
</style>
