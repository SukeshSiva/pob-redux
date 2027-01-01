<script lang="ts">
  import { engine, type GemSearchRow } from "$lib/engine.svelte";
  import { formatNumber } from "$lib/i18n/format";
  import { build } from "$lib/state/build.svelte";
  import { bench, inside, lead, nameOf, type Kind } from "./bench.svelte";
  import GemChip from "./GemChip.svelte";
  import { hub } from "./hub.svelte";
  import Why from "./Why.svelte";
  import { browseWhy } from "./why";
  import Share from "./Share.svelte";
  import { heatAt } from "./levels";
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
  // A socket still to be unlocked is planned with gems still to come.
  $effect(() => {
    if (!bench.ahead) return;
    bench.ahead = false;
    ready = false;
  });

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
    void build.info?.generation;
    const group = target?.index;
    const names = weighed;
    if (group === undefined || !names.length) return;
    const t = setTimeout(() => void bench.weigh([{ group, names }]), 250);
    return () => clearTimeout(t);
  });

  const skill = $derived(target ? nameOf(lead(target)) : "");
  /** Who a count is out of: for a support, the builds that run this skill, or all of them when fewer than two do. */
  const votes = $derived(hub.voters(skill));
  const of = $derived(supports ? votes.of : hub.watch ? hub.shown : []);
  const whole = $derived(of.reduce((n, s) => n + s.rank, 0));
  const running = $derived(new Map(hub.skills.map((s) => [s.name, s.by])));
  const uses = $derived(
    new Map(
      bench.rows.flatMap((r) => {
        const by = new Set(supports ? votes.users(r.name) : (running.get(r.name) ?? []));
        const own = of.filter((s) => by.has(s.id));
        return own.length ? [[r.name, { by: own, weight: own.reduce((n, s) => n + s.rank, 0) }] as const] : [];
      }),
    ),
  );
  const have = $derived(supports ? new Set(target ? inside(target).map(nameOf) : []) : hub.myGems);
  const ofKind = (r: GemSearchRow) => {
    const k = hub.facts[r.name]?.kind;
    return supports ? k === "support" || k === "lineage" : k === bench.kind;
  };
  const pool = $derived(bench.rows.filter((r) => ofKind(r) && (!fits || fits.has(r.name))));
  const weighed = $derived(supports && fits ? pool.map((r) => r.name) : []);
  const gain = $derived(target ? bench.gains[target.index] : undefined);
  const measuring = $derived(weighed.some((n) => !gain?.has(n)));
  const tags = $derived([...new Set(pool.flatMap((r) => [r.gemType, ...(r.tags ?? "").split(", ")]).filter((t): t is string => !!t && t !== "Support"))].sort());
  const levelOf = (name: string) => hub.facts[name]?.level ?? 1;
  const pct = (name: string) => (!measuring && gain?.has(name) ? gain.get(name)! * 100 : null);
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
      // The "Taken by at least" slider above counts here too, whatever the list is sorted by.
      .filter((r) => !hub.minShare || !whole || (uses.get(r.name)?.weight ?? 0) / whole >= hub.minShare - 1e-6)
      .filter((r) => words.every((w) => `${r.name} ${r.gemType} ${r.tags}`.toLowerCase().includes(w)))
      .sort((a, b) => by[sort](a, b) || (uses.get(b.name)?.weight ?? 0) - (uses.get(a.name)?.weight ?? 0) || a.name.localeCompare(b.name));
  });
  const shown = $derived(found.slice(0, most));
  $effect.pre(() => gemArt.want(shown.map((r) => r.name)));
  const why = $derived(supports && !measuring && sort === "damage" ? browseWhy(skill, found.slice(0, 40).filter((r) => !have.has(r.name)).map((r) => ({ name: r.name, gain: (pct(r.name) ?? 0) / 100, by: uses.get(r.name)?.by.length ?? 0 })), of.length, votes.who) : "");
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
<p class="dim">{found.length} {found.length === 1 ? "gem" : "gems"}{supports && target ? ` that work with ${nameOf(lead(target))}` : ""}. Drag one onto your build, or press Add.{supports && measuring ? " Measuring the damage of each." : ""}{#if of.length > 1}{" "}Counts are out of the {of.length} {supports && votes.own ? votes.who : supports ? "ticked builds, on any skill" : "ticked builds"}.{#if hub.minShare}{" "}Showing what at least {Math.round(hub.minShare * 100)}% of them take.{/if}{/if}</p>
<Why text={why} ask="Why this order?" open />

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
        {#if use}<Share n={use.by.length} of={of.length} heat={heatAt(use.weight / whole, of.map((s) => s.rank))} title={hub.names(use.by)} />{/if}
        {#if !have.has(r.name)}<button class="btn sm" disabled={build.busy > 0} aria-label={`Add ${r.name}`} onclick={() => pick(r.name)}>Add</button>{/if}
      </div>
    </div>
  {:else}<p class="dim">{bench.rows.length ? hub.minShare && whole ? "No gem here is taken by that many builds. Pull the slider above down a bit." : (ready ? "Nothing at your level. Untick the box to see later gems." : "No gem matches.") : "Reading the gems"}</p>{/each}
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
