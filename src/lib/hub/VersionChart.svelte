<script lang="ts">
  import { formatNumber } from "$lib/i18n/format";
  import { enhance } from "./enhance.svelte";
  import { hub, same, type Numbers } from "./hub.svelte";
  import { versions } from "./numbers.svelte";

  /** Your version and every AI version next to each other, each bar on the same scale. A click opens one. */
  const SCORES: { stat: keyof Numbers; name: string; tone: string }[] = [
    { stat: "CombinedDPS", name: "Damage", tone: "--brand" },
    { stat: "TotalEHP", name: "Toughness", tone: "--c-es" },
    { stat: "Life", name: "Life", tone: "--c-life" },
  ];
  const plans = $derived(hub.base ? [hub.base, ...hub.ais] : []);
  const rows = $derived(plans.map((plan, i) => ({ plan, own: i === 0, name: i === 0 ? "Yours" : hub.titleOf(plan).replace("AI version", "AI"), now: versions.of(plan) })));
  const yours = $derived(rows[0]?.now ?? null);
  const top = $derived(Object.fromEntries(SCORES.map(({ stat }) => [stat, Math.max(1, ...rows.map((r) => r.now?.[stat] ?? 0))])));
  const idle = $derived(!enhance.step && !hub.busy);
  $effect(() => {
    if (idle && hub.ais.length) void versions.load(plans);
  });
  const gain = (r: (typeof rows)[number], stat: keyof Numbers) => {
    const [a, b] = [yours?.[stat] ?? 0, r.now?.[stat] ?? 0];
    return r.own || !a || !r.now ? null : ((b - a) / a) * 100;
  };
  const words = (g: number) => (Math.abs(g) < 0.05 ? "same" : `${g > 0 ? "+" : ""}${formatNumber(g, { maximumFractionDigits: Math.abs(g) < 10 ? 1 : 0 })}%`);
</script>

<div class="chart" role="group" aria-label="Your version next to its AI versions">
  <div class="head"><span></span>{#each SCORES as s (s.stat)}<small>{s.name}</small>{/each}</div>
  {#each rows as r (r.plan.path)}
    <button class={["row", { on: same(r.plan.path, hub.file), own: r.own }]} aria-pressed={same(r.plan.path, hub.file)} disabled={!idle} title={`Open ${r.name}`} onclick={() => enhance.show(r.plan)}>
      <span class="name">{r.name}</span>
      {#each SCORES as s (s.stat)}
        {const g = $derived(gain(r, s.stat))}
        <span class="cell num">
          <b>{r.now?.[s.stat] !== undefined ? formatNumber(r.now[s.stat]!, { maximumFractionDigits: 0 }) : versions.busy ? "..." : "-"}</b>
          {#if g !== null}<small class={Math.abs(g) < 0.05 ? "" : g > 0 ? "up" : "down"}>{words(g)}</small>{/if}
          <i class="bar"><i style:width="{((r.now?.[s.stat] ?? 0) / top[s.stat]!) * 100}%" style:background={`var(${s.tone})`}></i></i>
        </span>
      {/each}
    </button>
  {/each}
</div>

<style>
  .chart {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .head,
  .row {
    display: grid;
    grid-template-columns: 40px repeat(3, minmax(0, 1fr));
    gap: 4px 8px;
    padding: 6px 10px;
    text-align: left;
  }
  .head {
    padding-block: 0;
  }
  .row {
    align-items: start;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
    background: var(--bg-2);
    color: var(--fg-1);
    font: inherit;
    font-size: var(--fs-sm);
    cursor: var(--cursor-pointer, pointer);
  }
  .row:hover:not(:disabled) {
    border-color: var(--line-2);
    color: var(--fg-0);
  }
  .row.on {
    border-color: var(--ai);
    background: color-mix(in oklab, var(--ai) 16%, var(--bg-2));
    color: var(--fg-0);
  }
  .row.own.on {
    border-color: var(--focus);
    background: color-mix(in oklab, var(--focus) 16%, var(--bg-2));
  }
  .name {
    font-weight: 600;
  }
  .cell {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 4px;
    letter-spacing: -0.02em;
  }
  small {
    color: var(--fg-2);
    font-size: var(--fs-xs);
  }
  small.up {
    color: var(--ok);
  }
  small.down {
    color: var(--bad);
  }
  .bar {
    display: block;
    flex: 1 0 100%;
    height: 5px;
    margin-top: 3px;
    overflow: hidden;
    border-radius: 3px;
    background: var(--bg-3);
  }
  .bar i {
    display: block;
    height: 100%;
    border-radius: 3px;
  }
</style>
