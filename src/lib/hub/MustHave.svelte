<script lang="ts">
  import { engine, type ItemInfo } from "$lib/engine.svelte";
  import { build } from "$lib/state/build.svelte";
  import { stripPobText } from "$lib/pobtext";
  import { hub, message } from "./hub.svelte";
  import { shop } from "./shop";
  import { hasItem, mustHaves, STEPS, type MustHave } from "./steps";
  import Share from "./Share.svelte";
  import { tip } from "./tip.svelte";

  /** Only the part for the level the build is at. */
  let { now = false }: { now?: boolean } = $props();
  const builds = $derived(hub.watch ? hub.gearOf : []);
  const my = $derived(build.info?.level ?? 1);
  const stones = $derived(STEPS[hub.steps].stones);
  const here = $derived(stones.find((b) => b.level !== null && b.level >= my) ?? stones.at(-1)!);
  const parts = $derived((now ? [{ name: `Level ${my}`, level: my }] : hub.level === null ? stones : [stones.find((s) => s.level === hub.level) ?? { name: `Level ${hub.level}`, level: hub.level }]).map((b) => ({ ...b, ...mustHaves(builds, b.level) })).filter((p) => p.items.length));

  let mine = $state.raw<ItemInfo[]>([]);
  $effect(() => {
    void build.rev;
    void build.info?.generation;
    void engine.getItems().then((r) => (mine = r.items), () => {});
  });
  const have = (m: MustHave) => hasItem(mine, m);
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
        <li class={{ got, most: m.by.length / p.of >= 0.5 }}>
          <span class="tick" aria-label={got ? "You have it" : "You don't have it"}>{got ? "✓" : ""}</span>
          <span class={["item", { unique: m.unique }]} role="note" onmouseenter={(e) => m.text && tip.item(e, m.text, slotOf(m))} onmouseleave={tip.hide}>{stripPobText(m.name)}</span>
          <small>{m.slot}</small>
          <Share n={m.by.length} of={p.of} title={hub.names(builds.filter((b) => m.by.includes(b.id)).map((b) => ({ label: b.label, ref: b })))} />
          {#if !got && m.base}<button class="btn sm ghost" disabled={!!finding} title="Opens a search for it on the official trade site" onclick={() => find(m)}>{finding === m.name ? "Opening" : "Trade"}</button>{/if}
          {#if !now && !got && m.text && m.slot !== "Jewel"}<button class="btn sm ghost" disabled={build.busy > 0} title="Puts a copy in your plan. Undo takes it off again." onclick={() => hub.edit(`Tried on ${m.name}`, () => engine.equipItemRaw(m.text!))}>Try on</button>{/if}
        </li>
      {/each}
    </ul>
  </div>
{:else}<p class="dim">{builds.length ? "No two of these builds share an item here." : "Tick a watchlist build to see what everyone wears."}</p>{/each}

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
  li {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 28px;
    font-size: var(--fs-sm);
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
