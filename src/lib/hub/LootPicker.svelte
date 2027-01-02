<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import ItemIcon from "$lib/components/ItemIcon.svelte";
  import { engine } from "$lib/engine.svelte";
  import { build } from "$lib/state/build.svelte";
  import { game } from "$lib/state/game.svelte";
  import { card } from "./card.svelte";
  import { hub, message } from "./hub.svelte";
  import { ACTS } from "./levels";
  import { actName, allLoot, END_ACT, type LootItem } from "./loot";
  import { picks } from "./picks.svelte";
  import Share from "./Share.svelte";
  import { world } from "./world.svelte";

  let query = $state("");
  let kind = $state<"" | "u" | "b" | "picked">("");
  let act = $state(0);
  let ticked = $state(false);
  let error = $state("");
  /** The base of every unique, for guides that only give a name. */
  let uniques = $state.raw<Map<string, string>>(new Map());
  $effect(() => {
    void game.current;
    picks.load().catch((e) => (error = message(e)));
    void engine.itemDbList({ db: "unique", limit: 5000 }).then((r) => (uniques = new Map(r.items.map((i) => [i.name.split(",")[0]!.trim(), i.baseName ?? ""]))), () => {});
  });

  /** The level each base can be worn at. */
  let levels = $state.raw<Map<string, number>>(new Map());
  $effect(() => {
    void game.current;
    void engine.craftBases().then((r) => (levels = new Map(Object.values(r.bases).flat().map((b) => [b.name, b.level ?? 0]))), () => {});
  });

  const everyone = $derived([...hub.refs, ...world.styles.flatMap((s, i) => world.guides(s).map((g, j) => ({ ...g.ref, id: -(i * 100 + j + 1) })))]);
  const builds = $derived(ticked ? hub.gearOf : everyone);
  const unread = $derived(world.styles.filter((s) => world.guides(s).length < s.guides.filter((g) => !world.failed[g.id]).length));
  const all = $derived(allLoot(builds, uniques, levels).filter((i) => !picks.known.size || picks.known.has(i.base)));
  const found = $derived(
    all.filter((i) => (!act || i.act === act) && (!kind || (kind === "picked" ? picks.keys.has(i.key) : i.key.startsWith(kind))) && (!query || `${i.name} ${i.base} ${i.slot}`.toLowerCase().includes(query.trim().toLowerCase()))),
  );
  const acts = $derived([...ACTS.map((a) => a.act), END_ACT].map((a) => ({ act: a, list: found.filter((i) => i.act === a) })).filter((g) => g.list.length));
  const done = $derived(found.length > 0 && found.every((i) => picks.keys.has(i.key)));
  const who = (i: LootItem) => hub.names(builds.filter((b) => i.by.includes(b.id)).map((b) => ({ label: b.label, ref: b })));
  const KINDS = [["", "Everything"], ["u", "Uniques"], ["b", "Bases"], ["picked", "My picks"]] as const;

  async function save() {
    error = "";
    try {
      await picks.save();
      build.say("Your picks are in the item filter.");
    } catch (e) {
      error = message(e);
    }
  }
</script>

<header class="top">
  <h2>Pick what should stand out when it drops</h2>
  <p class="dim">Every item {ticked ? "your ticked builds" : "all your watchlists"} recommend, in every act. Tick the ones you want and add them to your item filter. It only highlights: nothing gets hidden or changed.</p>
</header>

<div class="bar">
  <div class="seg" role="group" aria-label="What to show">{#each KINDS as [k, name] (k)}<button class={{ on: kind === k }} aria-pressed={kind === k} onclick={() => (kind = k)}>{name}{k === "picked" && picks.list.length ? ` (${picks.list.length})` : ""}</button>{/each}</div>
  <input class="input" placeholder="Search items" aria-label="Search items" bind:value={query} />
  <label><input type="checkbox" bind:checked={ticked} /> Only builds I ticked</label>
</div>
<div class="bar">
  <div class="seg" role="group" aria-label="Part of the game"><button class={{ on: !act }} aria-pressed={!act} onclick={() => (act = 0)}>All acts</button>{#each [...ACTS.map((a) => a.act), END_ACT] as a (a)}<button class={{ on: act === a }} aria-pressed={act === a} onclick={() => (act = a)}>{actName(a)}</button>{/each}</div>
  <span class="dim num">{found.length} {found.length === 1 ? "item" : "items"}</span>
  <button class="btn sm" disabled={!found.length} onclick={() => picks.set(found, !done)}>{done ? "Untick these" : "Tick all of these"}</button>
  {#if !ticked && unread.length}<button class="btn sm ghost" disabled={!!world.busy} title="Lists from the app you never ticked have not been read yet" onclick={async () => { for (const s of unread) await hub.refreshWorld(s.key); }}>{world.busy ? "Reading" : `Read ${unread.length} more ${unread.length === 1 ? "list" : "lists"}`}</button>{/if}
</div>

{#each acts as g (g.act)}
  <section>
    <h3>{actName(g.act)} <small>{g.list.filter((i) => picks.keys.has(i.key)).length} of {g.list.length} ticked</small></h3>
    <div class="grid">
      {#each g.list as i (i.key)}
        {const on = $derived(picks.keys.has(i.key))}
        <div class={["loot", { on }]}>
          <label class="box"><input type="checkbox" checked={on} aria-label={`Highlight ${i.name}`} onchange={() => picks.set([i], !on)} /></label>
          <button class="open" title="Show this item" onclick={() => card.open({ name: i.name, base: i.base, unique: i.unique, slot: i.slot, text: i.text })}>
            <span class="art"><ItemIcon item={{ game: game.current, name: i.name, baseName: i.base, rarity: i.unique ? "UNIQUE" : "NORMAL" }} /></span>
            <span class="name"><b class={{ unique: i.unique }}>{i.name}</b><small>{i.unique ? i.base : i.slot}</small></span>
          </button>
          <Share n={i.by.length} of={builds.length} title={who(i)} />
        </div>
      {/each}
    </div>
  </section>
{:else}<p class="dim">{kind === "picked" ? "Nothing ticked yet." : builds.length ? "No item matches." : "Your watchlist is empty. Add a build on the Watchlists tab."}</p>{/each}

<div class="foot">
  <div>
    <b>{picks.list.length} {picks.list.length === 1 ? "item" : "items"} picked</b>
    {#if error}<small class="down" role="alert">{error}</small>
    {:else if picks.look && picks.look.saved && !picks.stale}<small class="ok">In your filter. {picks.look.on ? "In the game, press the reload button next to Options, Game, Item Filter." : "In the game, open Options, Game, Item Filter and choose PoB Exilodus."}</small>
    {:else if picks.look}<small>{picks.look.base ? `Goes on top of ${picks.look.base}, the filter you use now. That one stays as it is.` : "You use no filter now, so everything else keeps its normal look."}</small>{/if}
    <small>A filter can't read a unique's name before it is identified, so any unique on the same base lights up.</small>
  </div>
  {#if picks.list.length}<button class="btn sm ghost" onclick={() => picks.set([...picks.list], false)}>Clear picks</button>{/if}
  <button class="btn primary" disabled={picks.busy || !picks.look || (!picks.list.length && !picks.look.saved) || !picks.stale} onclick={save}><Icon name="check" size={13} /> {picks.busy ? "Adding" : !picks.stale ? "Added" : picks.look?.saved ? "Update my item filter" : "Add to my item filter"}</button>
</div>

<style>
  .top {
    margin-top: 14px;
  }
  h2 {
    margin: 0;
    font-size: var(--fs-lg);
  }
  p {
    margin: 4px 0 12px;
    line-height: 1.5;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    margin-bottom: 10px;
  }
  .bar label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .seg {
    display: inline-flex;
    flex-wrap: wrap;
    border: 1px solid var(--line-1);
  }
  .seg button {
    padding: 4px 12px;
    border: 0;
    background: transparent;
    color: var(--fg-2);
    font: inherit;
    cursor: var(--cursor-pointer, pointer);
  }
  h3 {
    display: flex;
    align-items: baseline;
    gap: 10px;
    margin: 16px 0 8px;
    font-size: var(--fs-md);
  }
  small {
    color: var(--fg-3);
    font-size: var(--fs-xs);
    font-weight: 400;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr));
    gap: 8px;
  }
  .loot {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    padding-right: 12px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-1);
    background: var(--bg-1);
  }
  .loot:hover {
    border-color: var(--line-2);
  }
  .loot.on {
    border-color: var(--ok);
    background: color-mix(in oklab, var(--ok) 9%, var(--bg-1));
  }
  /* The whole left edge ticks, not only the small square. */
  .box {
    display: grid;
    align-self: stretch;
    place-items: center;
    width: 40px;
    cursor: var(--cursor-pointer, pointer);
  }
  .open {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 10px;
    min-width: 0;
    padding: 6px 0;
    border: 0;
    background: transparent;
    color: var(--fg-0);
    font: inherit;
    text-align: left;
    cursor: var(--cursor-pointer, pointer);
  }
  .art {
    display: grid;
    flex: none;
    place-items: center;
    width: 34px;
    height: 42px;
    overflow: hidden;
  }
  .name {
    min-width: 0;
  }
  .name b,
  .name small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .unique {
    color: var(--c-unique);
  }
  .foot {
    position: sticky;
    z-index: 2;
    bottom: -22px;
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 18px -24px -22px;
    padding: 12px 24px;
    border-top: 1px solid var(--line-1);
    background: var(--bg-2);
  }
  .foot > div {
    flex: 1;
  }
  .foot small {
    display: block;
    line-height: 1.5;
  }
  .foot .ok {
    color: var(--ok);
  }
  .foot .down {
    color: var(--bad);
  }
</style>
