<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import ItemIcon from "$lib/components/ItemIcon.svelte";
  import { engine, type ItemDbRow } from "$lib/engine.svelte";
  import { build } from "$lib/state/build.svelte";
  import { game } from "$lib/state/game.svelte";
  import { bench } from "./bench.svelte";
  import { hub, message } from "./hub.svelte";
  import { shop } from "./shop";
  import { family } from "./sockets";
  import type { MustHave } from "./steps";
  import Moves from "./Moves.svelte";
  import { card } from "./card.svelte";
  import { tip } from "./tip.svelte";
  import { worth } from "./worth.svelte";

  type Row = ItemDbRow & { req?: { level?: number } };
  const PAGE = 60;
  const SLOTS = ["Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots", "Belt", "Amulet", "Ring 1", "Flask 1", "Charm 1"];
  let query = $state("");
  let type = $state("");
  let ready = $state(false);
  let sort = $state<"gain" | "level" | "late" | "name">("name");
  let most = $state(PAGE);
  let rows = $state.raw<Row[]>([]);
  let types = $state.raw<{ type: string; count: number }[]>([]);

  $effect(() => {
    const ask = { db: "unique" as const, query, type: type || undefined, slot: bench.slot || undefined, limit: 5000 };
    let live = true;
    const t = setTimeout(async () => {
      const r = await engine.itemDbList(ask).catch(() => null);
      if (!live || !r) return;
      rows = r.items as Row[];
      if (!type) types = r.types;
    }, 150);
    return () => {
      live = false;
      clearTimeout(t);
    };
  });
  const many = (s: string) => /^(Ring|Flask|Charm)/.test(s);
  const my = $derived(build.info?.level ?? 1);
  const need = (r: Row) => r.req?.level ?? 1;
  const found = $derived(rows.filter((r) => !ready || need(r) <= my).sort((a, b) => (sort === "gain" ? scoreOf(b) - scoreOf(a) : sort === "level" ? need(a) - need(b) : sort === "late" ? need(b) - need(a) : 0) || a.name.localeCompare(b.name)));
  const scoreOf = (r: Row) => worth.by[short(r)]?.score ?? -99;
  // Sorting by gain needs every match tried, and there it starts with what the slot and search leave over.
  $effect(() => {
    void build.rev;
    void build.info?.generation;
    if (sort !== "gain") return;
    const list = rows.filter((r) => r.type !== "Jewel" && (!ready || need(r) <= my));
    const t = setTimeout(() => worth.want(list.map((r) => ({ name: short(r), slot: bench.slot || undefined, text: async () => (await engine.itemDbRaw("unique", r.name)).raw }))), 250);
    return () => clearTimeout(t);
  });
  const short = (r: Row) => r.name.split(",")[0]!.trim();
  const slotOf = (r: Row) => r.slot ?? (r.type === "Charm" || r.type === "Flask" || r.type === "Ring" ? `${r.type} 1` : r.type);

  const wear = (r: Row, slot?: string) => hub.edit(`Tried on ${short(r)}`, () => engine.itemDbEquip("unique", r.name, slot));
  const goal = async (r: Row): Promise<MustHave> => ({ name: short(r), base: r.baseName ?? "", slot: family(slotOf(r)), unique: true, by: [], text: (await engine.itemDbRaw("unique", r.name)).raw });
  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (e) {
      hub.problems = [message(e)];
    }
  }
</script>

<div class="bar">
  <label>Slot <select class="select sm" bind:value={bench.slot} onchange={() => { type = ""; most = PAGE; }}><option value="">Any</option>{#each SLOTS as s (s)}<option value={s}>{many(s) ? family(s) : s}</option>{/each}</select></label>
  <label>Type <select class="select sm" bind:value={type} onchange={() => (most = PAGE)}><option value="">Any</option>{#each types as t (t.type)}<option value={t.type}>{t.type} ({t.count})</option>{/each}</select></label>
  <input class="input" placeholder="Search names and stats" aria-label="Search uniques" bind:value={query} oninput={() => (most = PAGE)} />
  <label>Sort <select class="select sm" bind:value={sort}><option value="name">Name</option><option value="gain">Best for me</option><option value="level">Earliest first</option><option value="late">Latest first</option></select></label>
  <label><input type="checkbox" bind:checked={ready} /> Only what level {my} can wear</label>
</div>
<p class="dim">{found.length} {found.length === 1 ? "unique" : "uniques"}. Drag one onto a gear slot, or press Try on. The star keeps it with your endgame items.{#if sort === "gain" && worth.left} Trying them on your build, {worth.left} to go.{/if}</p>

<div class="tiles">
  {#each found.slice(0, most) as r (r.name)}
    <div class="tile" role="group" aria-label={short(r)} onpointerdown={(e) => bench.dragItem(e, { name: short(r), base: r.baseName, rarity: r.rarity, slot: slotOf(r) }, (to) => void wear(r, to))}>
      <span class="art"><ItemIcon item={{ game: game.current, name: short(r), baseName: r.baseName, rarity: r.rarity }} fallback="" /></span>
      <div class="text">
        <button class="link name" onclick={() => card.open({ name: short(r), base: r.baseName, unique: true, slot: slotOf(r) })} onmouseenter={(e) => tip.show(e, () => engine.itemTooltip({ db: "unique", name: r.name }))} onmouseleave={tip.hide}>{short(r)}</button>
        <small>{r.baseName} · <span class={{ warn: need(r) > my }}>level {need(r)}</span></small>
        {#if worth.by[short(r)]}<Moves list={worth.by[short(r)]!.moves} most={3} />{/if}
        <ul>{#each r.mods.slice(0, 3) as m, i (i)}<li>{m}</li>{/each}</ul>
        <div class="end">
          <button class={["btn sm ghost icon star", { on: bench.isGoal({ name: short(r) }) }]} title="Keep it with my endgame items" aria-label={`Keep ${short(r)} with my endgame items`} aria-pressed={bench.isGoal({ name: short(r) })} onclick={() => run(async () => bench.setGoal(await goal(r)))}><Icon name="star-fill" size={12} /></button>
          {#if r.type !== "Jewel"}<button class="btn sm ghost" title="Opens a search for it on the official trade site" onclick={() => run(async () => shop((await goal(r)).text!, slotOf(r), true))}>Trade</button>
          <button class="btn sm" disabled={build.busy > 0} onclick={() => wear(r, bench.slot || undefined)}>Try on</button>{/if}
        </div>
      </div>
    </div>
  {:else}<p class="dim">No unique matches.</p>{/each}
</div>
{#if found.length > most}<button class="btn" onclick={() => (most += PAGE)}>Show more</button>{/if}

<style>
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
    width: 220px;
  }
  p {
    margin: 10px 0;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 310px), 1fr));
    gap: 8px;
    margin-bottom: 12px;
  }
  .tile {
    display: flex;
    gap: 10px;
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
  .art {
    display: grid;
    flex: none;
    place-items: center;
    width: 48px;
    height: 64px;
  }
  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
  .name {
    align-self: flex-start;
    color: var(--c-unique);
  }
  small {
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  ul {
    margin: 4px 0;
    padding: 0;
    color: var(--fg-2);
    font-size: var(--fs-xs);
    line-height: 1.5;
    list-style: none;
  }
  .end {
    display: flex;
    justify-content: flex-end;
    gap: 4px;
    margin-top: auto;
  }
  .star {
    margin-right: auto;
    color: var(--fg-3);
  }
  .star.on,
  .warn {
    color: var(--warn);
  }
</style>
