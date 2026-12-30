<script lang="ts">
  import { engine, type GemSearchRow } from "$lib/engine.svelte";
  import { build } from "$lib/state/build.svelte";
  import { formatNumber } from "$lib/i18n/format";
  import GemChip from "./GemChip.svelte";
  import { hub } from "./hub.svelte";
  import type { Pick } from "./levels";
  import Share from "./Share.svelte";

  let { kind, group, onclose }: { kind: "skill" | "spirit" | "support"; group?: number; onclose: () => void } = $props();

  type Row = { name: string; gemId: string; level: number; by: Pick | undefined; diff: number | null };
  let query = $state("");
  let ready = $state(true);
  let found = $state.raw<GemSearchRow[]>([]);
  let base = $state<number | null>(null);
  let loading = $state(false);

  const my = $derived(build.info?.level ?? 1);
  const target = $derived(group === undefined ? null : (build.skills?.socketGroups.find((g) => g.index === group) ?? null));
  const mainName = $derived(target?.gems.find((g) => !g.support)?.nameSpec ?? null);
  const uses = $derived.by(() => {
    const out = new Map<string, Pick>();
    if (kind !== "support") for (const s of hub.skills) out.set(s.name, s);
    else for (const l of hub.skills.find((s) => s.name === mainName)?.links ?? []) out.set(l.name, l);
    return out;
  });
  const have = $derived(new Set((kind === "support" ? (target?.gems ?? []) : (build.skills?.socketGroups ?? []).flatMap((g) => g.gems)).map((g) => g.nameSpec ?? g.name)));

  $effect(() => {
    if (kind !== "support" || group === undefined) return;
    const q = query;
    void build.rev;
    let live = true;
    loading = true;
    const t = setTimeout(async () => {
      const r = await engine.gemSearch({ groupIndex: group, query: q, onlySupports: true, validOnly: true, sortByDps: true, limit: 80 }).catch(() => null);
      if (!live) return;
      loading = false;
      found = r?.gems ?? [];
      base = r?.baseDps ?? null;
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  });

  const rows = $derived.by<Row[]>(() => {
    const q = query.trim().toLowerCase();
    const list: Row[] =
      kind === "support"
        ? found.map((g) => ({ name: g.name, gemId: g.gemId, level: hub.facts[g.name]?.level ?? 1, by: uses.get(g.name), diff: g.dpsDiff ?? null }))
        : Object.values(hub.facts)
            .filter((f) => f.kind === kind && f.name.toLowerCase().includes(q))
            .map((f) => ({ name: f.name, gemId: f.gemId, level: f.level, by: uses.get(f.name), diff: null }));
    return list
      .filter((r) => !have.has(r.name) && (!ready || r.level <= my))
      .sort((a, b) => (b.diff ?? 0) - (a.diff ?? 0) || (b.by?.weight ?? 0) - (a.by?.weight ?? 0) || a.level - b.level || a.name.localeCompare(b.name))
      .slice(0, 60);
  });
  const pct = (d: number | null) => (d === null || !base || Math.abs(d / base) < 0.0005 ? null : (d / base) * 100);

  async function pick(r: Row) {
    onclose();
    await hub.addGem(r.name, group);
  }
</script>

<div class="picker">
  <div class="head">
    <input class="input" placeholder={`Search ${kind} gems`} bind:value={query} {@attach (el: HTMLInputElement) => el.focus()} onkeydown={(e) => e.key === "Escape" && onclose()} />
    <button class="btn sm ghost" onclick={onclose}>Close</button>
  </div>
  <label><input type="checkbox" bind:checked={ready} /> Only what level {my} can use</label>
  <div class="list">
    {#each rows as r (r.gemId)}
      {const p = $derived(pct(r.diff))}
      <button class="row" disabled={build.busy > 0} onclick={() => pick(r)}>
        <GemChip name={r.name} {group} />
        <span class="end">
          {#if p !== null}<b class={["num", p > 0 ? "up" : "down"]}>{p > 0 ? "+" : ""}{formatNumber(p, { maximumFractionDigits: 1 })}%</b>{/if}
          {#if r.by}<small><Share n={r.by.by.length} of={hub.shown.length} heat={hub.heatOf(r.by.weight)} unit="builds" /></small>{/if}
        </span>
      </button>
    {:else}<p class="dim">{loading ? "Measuring every support" : ready ? "Nothing at your level. Untick the box to see later gems." : "No gem matches."}</p>{/each}
  </div>
</div>

<style>
  .picker {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border: 1px solid var(--focus);
    border-radius: var(--r-1);
    background: var(--bg-2);
    font-size: var(--fs-sm);
  }
  .head {
    display: flex;
    gap: 6px;
  }
  .input {
    flex: 1;
    min-width: 0;
  }
  .list {
    max-height: 300px;
    overflow-y: auto;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 4px;
    border: 0;
    border-radius: var(--r-1);
    background: transparent;
    font: inherit;
    text-align: left;
    cursor: var(--cursor-pointer, pointer);
  }
  .row:hover {
    background: var(--bg-hover);
  }
  .end {
    flex: none;
    text-align: right;
  }
  .end small {
    display: block;
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  .up {
    color: var(--ok);
  }
  .down {
    color: var(--bad);
  }
  p {
    margin: 6px;
  }
</style>
