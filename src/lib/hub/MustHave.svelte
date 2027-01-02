<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { engine, type ItemInfo } from "$lib/engine.svelte";
  import { build } from "$lib/state/build.svelte";
  import { stripPobText } from "$lib/pobtext";
  import { bench } from "./bench.svelte";
  import { hub, message } from "./hub.svelte";
  import { shop } from "./shop";
  import { hasItem, mustHaves, STEPS, type MustHave } from "./steps";
  import Share from "./Share.svelte";
  import Moves from "./Moves.svelte";
  import { card } from "./card.svelte";
  import { tip } from "./tip.svelte";
  import { worth } from "./worth.svelte";
  import { mustWhy } from "./why";

  /** Only the part for the level the build is at, and the endgame. */
  let { now = false }: { now?: boolean } = $props();
  const builds = $derived(hub.watch ? hub.gearOf : []);
  const my = $derived(build.info?.level ?? 1);
  const stones = $derived(STEPS[hub.steps].stones);
  const here = $derived(stones.find((b) => b.level !== null && b.level >= my) ?? stones.at(-1)!);
  const END = { name: "Endgame", level: null };
  /** Your own endgame items and what builds end with always show, first; then the level asked for, or every step there. */
  const parts = $derived([
    { name: "My endgame items", level: null, of: 0, items: bench.goals },
    ...[END, ...(now ? [{ name: `Level ${my}`, level: my }] : hub.level === null ? stones.filter((s) => s.level !== null) : [stones.find((s) => s.level === hub.level) ?? { name: `Level ${hub.level}`, level: hub.level }])].map((b) => ({ ...b, ...mustHaves(builds, b.level) })).filter((p) => p.items.length),
  ]);

  let mine = $state.raw<ItemInfo[]>([]);
  $effect(() => {
    void build.rev;
    void build.info?.generation;
    void engine.getItems().then((r) => (mine = r.items), () => {});
  });
  const have = (m: MustHave) => hasItem(mine, m);
  // What each unique you lack would do for you, tried on your build.
  $effect(() => {
    void build.rev;
    void build.info?.generation;
    const list = parts.flatMap((p) => p.items).filter((m) => m.unique && m.text && m.slot !== "Jewel" && !have(m));
    const t = setTimeout(() => worth.want(list.map((m) => ({ name: m.name, slot: /^(Flask|Charm)$/.test(m.slot) ? undefined : slotOf(m), text: () => m.text! }))), 200);
    return () => clearTimeout(t);
  });
  let asked = $state("");
  let finding = $state("");
  async function find(m: MustHave) {
    finding = m.name;
    try {
      await shop(rawOf(m), slotOf(m), m.unique);
    } catch (e) {
      hub.problems = [`Trade search for ${m.name}: ${message(e)}`];
    } finally {
      finding = "";
    }
  }
  /** A guide may only name an item: name and base are enough to search for it. */
  const rawOf = (m: MustHave) => m.text ?? `Rarity: ${m.unique ? "UNIQUE" : "RARE"}\n${m.unique ? m.name : "New Item"}\n${m.base}`;
  /** A slot of its kind by the name the engine knows. Jewels go in sockets of the tree. */
  const slotOf = (m: MustHave) => {
    if (m.slot === "Jewel") return `Jewel ${[...(hub.model?.nodes.values() ?? [])].find((n) => n.kind === "socket" && !n.hidden)?.id}`;
    return /^(Weapon|Ring|Charm|Flask)$/.test(m.slot) ? `${m.slot} 1` : m.slot;
  };
</script>

{#each parts as p (p.name)}
  <div class={["part", { here: p.name === here.name && !now }]}>
    <h4>{hub.steps === "fives" || hub.steps === "tens" ? p.name.replace(/^\d/, (d) => `Level ${d}`) : p.name}{#if p.level !== null && !p.name.includes(String(p.level))}<small>up to level {p.level}</small>{/if}{#if p.name === here.name}<small class="you">you are here</small>{/if}</h4>
    <ul>
      {#each p.items as m (m.name)}
        {const got = $derived(have(m))}
        <li class={{ got, most: p.of > 0 && m.by.length / p.of >= 0.5 }} onpointerdown={(e) => bench.dragItem(e, { name: m.name, base: m.base, rarity: m.unique ? "UNIQUE" : "RARE", slot: slotOf(m) }, (to) => void hub.edit(`Tried on ${m.name}`, () => engine.equipItemRaw(rawOf(m), to)))}>
          <span class="tick" aria-label={got ? "You have it" : "You don't have it"}>{got ? "✓" : ""}</span>
          <button class={["item link", { unique: m.unique }]} onclick={() => card.open({ name: stripPobText(m.name), base: m.base || null, unique: m.unique, slot: m.slot, text: m.unique ? m.text : undefined })} onmouseenter={(e) => m.text && tip.item(e, m.text, slotOf(m))} onmouseleave={tip.hide}>{stripPobText(m.name)}</button>
          <small>{m.slot}</small>
          {#if !now && !got && worth.by[m.name]}<Moves list={worth.by[m.name]!.moves} most={2} none="" />{/if}
          {#if p.of}<Share n={m.by.length} of={p.of} title={hub.names(builds.filter((b) => m.by.includes(b.id)).map((b) => ({ label: b.label, ref: b })))} />{/if}
          <button class={["btn sm ghost icon star", { on: bench.isGoal(m) }]} aria-pressed={bench.isGoal(m)} title={bench.isGoal(m) ? "Take it off my endgame items" : "Keep it with my endgame items"} aria-label={`Keep ${m.name} with my endgame items`} onclick={() => bench.setGoal(m)}><Icon name="star-fill" size={12} /></button>
          <button class="because" aria-expanded={asked === `${p.name}/${m.name}`} onclick={() => (asked = asked === `${p.name}/${m.name}` ? "" : `${p.name}/${m.name}`)}>Why?</button>
          <span class="do">{#if !got && m.base}<button class="btn sm ghost" disabled={!!finding} title="Opens a search for it on the official trade site" onclick={() => find(m)}>{finding === m.name ? "Opening" : "Trade"}</button>{/if}
          {#if !now && !got && m.text && m.slot !== "Jewel"}<button class="btn sm ghost" disabled={build.busy > 0} title="Puts a copy in your plan. Undo takes it off again." onclick={() => hub.edit(`Tried on ${m.name}`, () => engine.equipItemRaw(m.text!))}>Try on</button>{/if}</span>
          {#if asked === `${p.name}/${m.name}`}<p class="reason">{mustWhy({ name: m.name, by: m.by.length, of: p.of, moves: got ? null : (worth.by[m.name]?.moves ?? null) })}{got ? " You already have it." : ""}</p>{/if}
        </li>
      {:else}<li class="dim">Press the star on any item to keep it here while you work towards it.</li>{/each}
    </ul>
  </div>
{/each}
{#if parts.length === 1}<p class="dim">{builds.length ? "No two of these builds share an item here." : "Tick a watchlist build to see what everyone wears."}</p>{/if}

<style>
  .part {
    margin-bottom: 8px;
    padding: 8px 12px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
    background: var(--bg-1);
  }
  .here {
    border-color: var(--focus);
  }
  h4 {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0 0 4px;
    font-size: var(--fs-sm);
  }
  small {
    color: var(--fg-3);
    font-size: var(--fs-xs);
    font-weight: 400;
  }
  .you {
    color: var(--focus);
  }
  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 440px), 1fr));
    gap: 2px 18px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .because {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--fg-2);
    font: inherit;
    text-decoration: underline dotted;
    text-underline-offset: 3px;
    cursor: var(--cursor-pointer, pointer);
  }
  .reason {
    flex: 1 1 100%;
    padding: 0 0 6px 24px;
    color: var(--fg-1);
    line-height: 1.5;
  }
  li {
    flex-wrap: wrap;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 28px;
    font-size: var(--fs-sm);
  }
  /* The same width on every row, so the counts line up. */
  .do {
    display: flex;
    flex: none;
    width: 126px;
  }
  .star {
    color: var(--fg-3);
  }
  .star.on {
    color: var(--warn);
  }
  .tick {
    flex: none;
    width: 16px;
    height: 16px;
    border: 1px solid var(--line-2);
    border-radius: 4px;
    color: var(--ok);
    font-weight: 700;
    line-height: 15px;
    text-align: center;
  }
  .got .item {
    color: var(--ok);
    font-weight: 700;
  }
  .got .tick {
    border-color: var(--ok);
  }
  .item {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .most .item {
    font-weight: 700;
  }
  .unique {
    color: var(--c-unique);
  }
  li small {
    margin-right: auto;
    white-space: nowrap;
  }
  p {
    margin: 0;
    font-size: var(--fs-sm);
  }
</style>
