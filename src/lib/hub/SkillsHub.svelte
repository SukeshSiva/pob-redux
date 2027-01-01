<script lang="ts">
  import { formatNumber } from "$lib/i18n/format";
  import { build } from "$lib/state/build.svelte";
  import { bench } from "./bench.svelte";
  import GemBrowser from "./GemBrowser.svelte";
  import GemChip from "./GemChip.svelte";
  import { hub } from "./hub.svelte";
  import Share from "./Share.svelte";
  import type { SkillPick } from "./levels";
  import Why from "./Why.svelte";
  import { bestSupportWhy } from "./why";

  const total = $derived(hub.shown.length);
  const mine = $derived((build.skills?.socketGroups ?? []).filter((g) => !g.mercenary).map((g) => ({ index: g.index, names: g.gems.map((x) => x.nameSpec ?? x.name ?? "") })));
  const groupOf = (skill: string) => mine.find((g) => g.names.includes(skill));
  const at = $derived(hub.level ?? build.info?.level ?? 1);
  const common = $derived(hub.skills.filter((s) => s.weight / hub.weight >= hub.minShare - 1e-6));
  const active = $derived(common.filter((s) => hub.facts[s.name]?.kind !== "spirit"));
  const spirit = $derived(common.filter((s) => hub.facts[s.name]?.kind === "spirit"));
  const loose = $derived(hub.shown.filter((s) => hub.level !== null && !s.snap.exact));
  const fits = (name: string) => (hub.facts[name]?.level ?? 1) <= at;
  // What their supports would add to the skills you have too.
  $effect(() => {
    void build.rev;
    void build.info?.generation;
    if (!hub.watch || bench.gems !== "builds") return;
    const own = [...active, ...spirit].flatMap((s) => {
      const g = groupOf(s.name);
      return g ? [{ group: g.index, names: s.links.map((l) => l.name).filter((n) => !g.names.includes(n)) }] : [];
    });
    const t = setTimeout(() => void bench.weigh(own), 300);
    return () => clearTimeout(t);
  });
  const gain = (group: number | undefined, name: string) => (group === undefined ? undefined : bench.gains[group]?.get(name));
  const pct = (v: number) => `${v > 0 ? "+" : ""}${formatNumber(v * 100, { maximumFractionDigits: Math.abs(v) < 0.1 ? 1 : 0 })}%`;
  const who = (by: number[]) => hub.names(hub.shown.filter((s) => by.includes(s.id)));
</script>

{#snippet block(s: SkillPick)}
  {const own = $derived(groupOf(s.name))}
  {const fact = $derived(hub.facts[s.name])}
  {const kin = $derived(new Set(own?.names.map(hub.kin)))}
  {const links = $derived(s.by.length > 1 ? s.links.filter((l) => l.weight / s.weight >= hub.minShare - 1e-6) : s.links)}
  {const lacks = $derived(own ? links.flatMap((l) => { const g = kin.has(hub.kin(l.name)) ? undefined : gain(own.index, l.name); return g === undefined ? [] : [{ name: l.name, gain: g, by: l.by.length }]; }) : [])}
  <article class={{ later: !fits(s.name) }}>
    <div class="skill">
      <span class="grab" role="presentation" onpointerdown={(e) => fact && bench.dragGem(e, s.name)}><GemChip name={s.name} size="md" have={!!own} /></span>
      <span class="use"><Share n={s.by.length} of={total} heat={hub.heatOf(s.weight)} bar title={who(s.by)} /></span>
      {#if !own && fact}<button class="btn sm" disabled={build.busy > 0} onclick={() => bench.add(s.name)}>Add to mine</button>{/if}
    </div>
    {#if !fits(s.name)}<p class="warn">Unlocks at level {fact?.level}{fact?.uncut ? ` with an ${fact.uncut}` : ""}</p>{/if}
    {#if s.by.length === 1 && total > 1}<p class="dim">Only {who(s.by).split("\n").at(-1)!.trim()} runs this, so there are no others to compare its supports with.</p>{/if}
    {#if links.length}
      <div class="links">
        {#each links.slice(0, 10) as l (l.name)}
          {const has = $derived(kin.has(hub.kin(l.name)))}
          {const adds = $derived(has ? undefined : gain(own?.index, l.name))}
          <span class="link grab" role="presentation" title={who(l.by)} onpointerdown={(e) => bench.dragGem(e, l.name)}>
            <GemChip name={l.name} have={has} group={own?.index} dim={!fits(l.name)} share={s.by.length > 1 ? { n: l.by.length, of: s.by.length, heat: hub.heatIn(l.weight, s.by), title: `${l.by.length} of the ${s.by.length} builds that run ${s.name} use it there. ${hub.usersOf(l.name).size} of all ${total} use it on some skill.` } : undefined}>
              {#if adds !== undefined && Math.abs(adds) >= 0.0005}<small class={["num", adds > 0 ? "up" : "down"]} title="What it would do to your {s.name}'s damage, tried on your build">{pct(adds)}</small>{/if}
              {#if own && !has && hub.facts[l.name]}<button class="btn sm ghost" disabled={build.busy > 0} aria-label={`Add ${l.name} to ${s.name}`} onclick={() => bench.put(l.name, own.index)}>Add</button>{/if}
            </GemChip>
          </span>
        {/each}
      </div>
    {/if}
    {#if lacks.length}<div class="because"><Why text={bestSupportWhy(s.name, lacks, s.by.length)} ask="Which one first, and why?" open={s === active.find((x) => groupOf(x.name))} /></div>{/if}
  </article>
{/snippet}

<div class="page hubpage" data-drop-slot="gem:out">
  <div class="seg" role="group" aria-label="What to look through">
    <button class={{ on: bench.gems === "builds" }} onclick={() => (bench.gems = "builds")}>What builds run</button>
    <button class={{ on: bench.gems === "all" }} onclick={() => (bench.gems = "all")}>Every gem</button>
  </div>
  {#if bench.gems === "all"}<GemBrowser />
  {:else if !hub.watch}
    <p class="dim">Turn the watchlist on to see what other builds run. Your own gems are in the My build column.</p>
  {:else if !total && !hub.refs.length}
    <p class="dim">Your watchlist is empty. Tick a world list above, or add a build on the Watchlists tab.</p>
  {:else if !total}
    <p class="dim">Tick a build above to see its gems.</p>
  {:else}
    <header>
      <h2>{total === 1 ? hub.shown[0]!.label : `What ${total} builds run`}{hub.level === null ? "" : ` at level ${hub.level}`}</h2>
      <p class="dim">The small number on a gem is the uncut gem level that makes it. A green level means you can use it now. A bold green name means you have it. Drag any gem onto your build, or hover it for the details. "3 of 4" on a support means 3 of the 4 builds that run that skill use it there, whatever level of the gem they have.</p>
      {#if loose.length}<p class="dim" title={loose.map((s) => s.label).join("\n")}>{loose.length} of {total} have no part of their own for level {hub.level}, so the app cut their next part down to the gems that level can use.</p>{/if}
    </header>
    <h3>Skills</h3>
    {#each active as s (s.name)}{@render block(s)}{:else}<p class="dim">None at this level.</p>{/each}
    <h3>Spirit gems</h3>
    {#each spirit as s (s.name)}{@render block(s)}{:else}<p class="dim">None at this level.</p>{/each}
  {/if}
</div>

<style>
  .up {
    color: var(--ok);
  }
  .down {
    color: var(--bad);
  }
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
  .seg + :global(*) {
    margin-top: 14px;
  }
  .page {
    flex: 1;
    min-height: 0;
    padding: 16px;
    overflow-y: auto;
    font-size: var(--fs-sm);
  }
  h2 {
    margin: 0;
    font-size: var(--fs-lg);
  }
  h3 {
    margin: 18px 0 8px;
    font-size: var(--fs-md);
  }
  p {
    margin: 4px 0;
    line-height: 1.5;
  }
  article {
    margin-bottom: 8px;
    padding: 10px 12px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
    background: var(--bg-1);
  }
  .skill {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
  }
  .use {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
    color: var(--fg-2);
  }
  .because {
    margin-top: 8px;
    padding-left: 40px;
  }
  .links {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
    gap: 4px 14px;
    margin-top: 8px;
    padding-left: 40px;
  }
  .link {
    display: flex;
    min-width: 0;
    min-height: 26px;
  }
  .grab {
    cursor: grab;
  }
  .warn {
    color: var(--warn);
  }
</style>
