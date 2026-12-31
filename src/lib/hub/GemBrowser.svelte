<script lang="ts">
  import { engine, type GemSearchRow } from "$lib/engine.svelte";
  import { formatNumber } from "$lib/i18n/format";
  import { build } from "$lib/state/build.svelte";
  import { bench, inside, lead, nameOf, type Kind } from "./bench.svelte";
  import GemChip from "./GemChip.svelte";
  import { hub } from "./hub.svelte";
  import type { Pick } from "./levels";
  import Share from "./Share.svelte";
  import { gemArt } from "./tip.svelte";

  const PAGE = 90;
  const KINDS: { kind: Kind; name: string }[] = [{ kind: "skill", name: "Skill gems" }, { kind: "spirit", name: "Spirit gems" }, { kind: "support", name: "Supports" }];
  const COLOURS = [{ name: "Strength", code: "^xE05030", css: "#e05030" }, { name: "Dexterity", code: "^x70FF70", css: "#70ff70" }, { name: "Intelligence", code: "^x7070FF", css: "#7070ff" }];
  type Sort = "damage" | "used" | "level" | "late" | "name";

  let query = $state("");
  let tag = $state("");
  let colour = $state("");
  let ready = $state(true);
  let chosen = $state<Sort | "">("");
  let most = $state(PAGE);
  let gain = $state.raw<{ group: number; base: number; by: Map<string, number> } | null>(null);
  let measuring = $state(false);

  void bench.load();
  const my = $derived(build.info?.level ?? 1);
  const supports = $derived(bench.kind === "support");
  const target = $derived(supports ? bench.target : null);
  const sort = $derived<Sort>(chosen && (chosen !== "damage" || supports) ? chosen : supports ? "damage" : "used");
  const fits = $derived(target ? bench.fits[target.index] : undefined);
  $effect(() => {
    void build.rev;
    void build.info?.generation;
    if (target) void bench.fit(target).catch(() => {});
  });
  // What each support would add to the skill, tried by the engine.
  $effect(() => {
    void build.rev;
    const group = target?.index;
    if (group === undefined) return;
    let live = true;
    measuring = true;
    const t = setTimeout(async () => {
      const r = await engine.gemSearch({ groupIndex: group, onlySupports: true, validOnly: true, sortByDps: true, limit: 5000 }).catch(() => null);
      if (!live) return;
      measuring = false;
      gain = r?.baseDps ? { group, base: r.baseDps, by: new Map(r.gems.flatMap((g) => (g.dpsDiff === undefined ? [] : [[g.name, g.dpsDiff]]))) } : null;
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  });

  const uses = $derived(new Map<string, Pick>((supports ? (hub.skills.find((s) => target && s.name === nameOf(lead(target)))?.links ?? []) : hub.skills).map((x) => [x.name, x])));
  const have = $derived(supports ? new Set(target ? inside(target).map(nameOf) : []) : hub.myGems);
  const ofKind = (r: GemSearchRow) => {
    const k = hub.facts[r.name]?.kind;
    return supports ? k === "support" || k === "lineage" : k === bench.kind;
  };
  const pool = $derived(bench.rows.filter((r) => ofKind(r) && (!fits || fits.has(r.name))));
  const tags = $derived([...new Set(pool.flatMap((r) => [r.gemType, ...(r.tags ?? "").split(", ")]).filter((t): t is string => !!t && t !== "Support"))].sort());
  const levelOf = (name: string) => hub.facts[name]?.level ?? 1;
  const pct = (name: string) => (gain && gain.group === target?.index && gain.by.has(name) ? (gain.by.get(name)! / gain.base) * 100 : null);
  const found = $derived.by(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const by: Record<Sort, (a: GemSearchRow, b: GemSearchRow) => number> = {
      damage: (a, b) => (pct(b.name) ?? -1e9) - (pct(a.name) ?? -1e9),
      used: (a, b) => (uses.get(b.name)?.weight ?? 0) - (uses.get(a.name)?.weight ?? 0),
      level: (a, b) => levelOf(a.name) - levelOf(b.name),
      late: (a, b) => levelOf(b.name) - levelOf(a.name),
      name: () => 0,
    };
    return pool
      .filter((r) => (!ready || levelOf(r.name) <= my) && (!colour || r.color === colour) && (!tag || r.gemType === tag || (r.tags ?? "").split(", ").includes(tag)))
      .filter((r) => words.every((w) => `${r.name} ${r.gemType} ${r.tags}`.toLowerCase().includes(w)))
      .sort((a, b) => by[sort](a, b) || (uses.get(b.name)?.weight ?? 0) - (uses.get(a.name)?.weight ?? 0) || a.name.localeCompare(b.name));
  });
  const shown = $derived(found.slice(0, most));
  $effect.pre(() => gemArt.want(shown.map((r) => r.name)));
  const pick = (name: string) => (supports ? target && bench.put(name, target.index) : bench.add(name));
</script>

<div class="bar">
  <div class="seg" role="group" aria-label="Kind of gem">
    {#each KINDS as k (k.kind)}<button class={{ on: bench.kind === k.kind }} onclick={() => { bench.kind = k.kind; tag = ""; most = PAGE; }}>{k.name}</button>{/each}
  </div>
  {#if supports}
    <label>For <select class="select sm" value={target?.index} onchange={(e) => bench.aim(Number(e.currentTarget.value))}>{#each bench.groups as g (g.index)}<option value={g.index}>{nameOf(lead(g))}</option>{/each}</select></label>
  {/if}
  <input class="input" placeholder="Search by name or tag" aria-label="Search gems" bind:value={query} oninput={() => (most = PAGE)} />
  <select class="select sm" aria-label="Tag" bind:value={tag} onchange={() => (most = PAGE)}><option value="">Any tag</option>{#each tags as t (t)}<option>{t}</option>{/each}</select>
  <span class="colours" role="group" aria-label="Attribute">
    {#each COLOURS as c (c.code)}<button class={{ on: colour === c.code }} style:--c={c.css} title={c.name} aria-label={c.name} aria-pressed={colour === c.code} onclick={() => { colour = colour === c.code ? "" : c.code; most = PAGE; }}></button>{/each}
  </span>
  <label>Sort <select class="select sm" value={sort} onchange={(e) => (chosen = e.currentTarget.value as Sort)}>
    {#if supports}<option value="damage">Most damage for me</option>{/if}
    <option value="used">Most used by builds</option>
    <option value="level">Earliest first</option>
    <option value="late">Latest first</option>
    <option value="name">Name</option>
  </select></label>
  <label><input type="checkbox" bind:checked={ready} /> Only what level {my} can use</label>
</div>
<p class="dim">{found.length} {found.length === 1 ? "gem" : "gems"}{supports && target ? ` that work with ${nameOf(lead(target))}` : ""}. Drag one onto your build, or press Add.{supports && measuring ? " Measuring the damage of each." : ""}</p>

<div class="tiles">
  {#each shown as r (r.gemId)}
    {const p = $derived(supports ? pct(r.name) : null)}
    {const use = $derived(uses.get(r.name))}
    <div class="tile" role="group" aria-label={r.name} onpointerdown={(e) => bench.dragGem(e, r.name)}>
      <GemChip name={r.name} size="md" have={have.has(r.name)} group={target?.index} />
      <small>{[r.lineage ? "" : r.gemType, r.tags].filter((x) => x && x !== "Support").join(", ")}</small>
      <div class="end">
        {#if levelOf(r.name) > my}<span class="warn">Level {levelOf(r.name)}</span>{/if}
        {#if p !== null && Math.abs(p) >= 0.05}<b class={["num", p > 0 ? "up" : "down"]} title="Change to your damage">{p > 0 ? "+" : ""}{formatNumber(p, { maximumFractionDigits: 1 })}%</b>{/if}
        {#if use}<Share n={use.by.length} of={hub.shown.length} heat={hub.heatOf(use.weight)} title={hub.names(hub.shown.filter((s) => use.by.includes(s.id)))} />{/if}
        {#if !have.has(r.name)}<button class="btn sm" disabled={build.busy > 0} aria-label={`Add ${r.name}`} onclick={() => pick(r.name)}>Add</button>{/if}
      </div>
    </div>
  {:else}<p class="dim">{bench.rows.length ? (ready ? "Nothing at your level. Untick the box to see later gems." : "No gem matches.") : "Reading the gems"}</p>{/each}
</div>
{#if found.length > most}<button class="btn" onclick={() => (most += PAGE)}>Show more</button>{/if}

<style>
  .seg {
    display: inline-flex;
    overflow: hidden;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
  }
  .seg button {
    padding: 4px 12px;
    border: 0;
    background: transparent;
    color: var(--fg-2);
    font: inherit;
    cursor: var(--cursor-pointer, pointer);
  }
  .seg button.on {
    background: var(--bg-active);
    color: var(--fg-0);
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-top: 12px;
  }
  .bar label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
  .bar .input {
    width: 200px;
  }
  .colours {
    display: inline-flex;
    gap: 6px;
  }
  .colours button {
    width: 20px;
    height: 20px;
    border: 2px solid transparent;
    border-radius: 50%;
    background: var(--c);
    opacity: 0.45;
    cursor: var(--cursor-pointer, pointer);
  }
  .colours .on {
    border-color: var(--fg-0);
    opacity: 1;
  }
  p {
    margin: 10px 0;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr));
    gap: 8px;
    margin-bottom: 12px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding: 10px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-1);
    background: var(--bg-1);
    cursor: grab;
  }
  .tile:hover {
    border-color: var(--line-2);
    background: var(--bg-2);
  }
  small {
    color: var(--fg-3);
    font-size: var(--fs-xs);
    line-height: 1.4;
  }
  .end {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    min-height: 24px;
    margin-top: auto;
  }
  .end .btn {
    margin-left: auto;
  }
  .warn {
    color: var(--warn);
  }
  .up {
    color: var(--ok);
  }
  .down {
    color: var(--bad);
  }
</style>
