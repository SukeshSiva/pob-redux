<script lang="ts">
  import { build } from "$lib/state/build.svelte";
  import { goTo } from "$lib/state/tabs.svelte";
  import { formatNumber } from "$lib/i18n/format";
  import { hub } from "./hub.svelte";
  import Share from "./Share.svelte";
  import { next } from "./next.svelte";
  import Why from "./Why.svelte";
  import { passiveWhy } from "./why";

  let { most = 6 }: { most?: number } = $props();
  $effect(() => {
    void build.rev;
    void build.info?.generation;
    void hub.onTree;
    void next.load();
  });
  const pct = (v: number | null) => (v === null || Math.abs(v) < 0.0005 ? null : `${v > 0 ? "+" : ""}${formatNumber(v * 100, { maximumFractionDigits: 1 })}%`);
</script>

{#each next.picks.slice(0, most) as p, i (p.id)}
  <div class={["pick", { stale: next.busy }]}>
    <button class="name" title={p.stats.join("\n")} onclick={() => goTo("tree", { view: "tree", node: p.id, name: p.name })}>{p.name}</button>
    <span class="why num">
      {#if pct(p.damage)}<span class={(p.damage ?? 0) > 0 ? "up" : "down"}>{pct(p.damage)} damage</span>{/if}
      {#if pct(p.defence)}<span class={(p.defence ?? 0) > 0 ? "up" : "down"}>{pct(p.defence)} toughness</span>{/if}
      <Share n={p.builds} of={p.total} heat={p.heat} unit="builds" /><span class="dim">{p.path.length} {p.asc ? "ascendancy " : ""}{p.path.length === 1 ? "point" : "points"}{p.later ? ", after your next trial" : ""}</span>
    </span>
    <button class="btn sm" disabled={build.busy > 0} title={p.later ? "You have no ascendancy point free in the game yet. Taking it here plans ahead." : "Takes it in your plan. Undo gives it back."} onclick={() => hub.takePath(`Took ${p.name}`, p.path)}>Take</button>
    <div class="full"><Why text={passiveWhy(p, next.picks.filter((x) => x.later === p.later))} open={i === 0} /></div>
  </div>
{:else}
  <p class="dim">{next.busy ? "Measuring what helps most" : !hub.on.length ? "Tick at least one watchlist build to get suggestions." : !hub.onTree.length ? "The ticked builds have no passives for this tree at this level." : "You already have everything close by that these builds take."}</p>
{/each}

<style>
  .pick {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 0 8px;
    padding: 6px 0;
    border-bottom: 1px solid var(--line-0);
    font-size: var(--fs-sm);
  }
  .pick .btn {
    grid-row: 1 / 3;
    grid-column: 2;
  }
  .full {
    grid-column: 1 / 3;
  }
  .stale {
    opacity: 0.6;
  }
  .name {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--fg-0);
    font: inherit;
    font-weight: 600;
    text-align: left;
    cursor: var(--cursor-pointer, pointer);
  }
  .name:hover {
    text-decoration: underline;
  }
  .why {
    display: flex;
    flex-wrap: wrap;
    gap: 0 8px;
    font-size: var(--fs-xs);
  }
  .up {
    color: var(--ok);
  }
  .down {
    color: var(--bad);
  }
  p {
    margin: 0;
    font-size: var(--fs-sm);
  }
</style>
