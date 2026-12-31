<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { engine } from "$lib/engine.svelte";
  import { build } from "$lib/state/build.svelte";
  import { stripPobText } from "$lib/pobtext";
  import { gear, type Rival, type SlotRow } from "./gear.svelte";
  import { hub } from "./hub.svelte";
  import Moves from "./Moves.svelte";
  import { bench } from "./bench.svelte";
  import MustHave from "./MustHave.svelte";
  import Share from "./Share.svelte";
  import { tip } from "./tip.svelte";
  import UniqueBrowser from "./UniqueBrowser.svelte";

  let open = $state<string | null>(null);
  $effect(() => {
    void build.rev;
    void build.info?.generation;
    void hub.on;
    void hub.stars;
    void hub.watch;
    const t = setTimeout(() => void gear.load(), 150);
    return () => clearTimeout(t);
  });

  const TEXT = { better: "Yours is better", even: "About the same", worse: "Theirs is better" };
  const title = (r: SlotRow) => (!r.verdict ? (r.rivals.length ? "Nothing to measure" : "No watched build has one") : r.later ? `Theirs is better once you can wear it` : TEXT[r.verdict]);
  const tally = $derived({ worse: gear.rows.filter((r) => r.verdict === "worse" && !r.later).length, even: gear.rows.filter((r) => r.verdict === "even").length, better: gear.rows.filter((r) => r.verdict === "better").length });
  const name = (r: SlotRow) => (r.mine ? stripPobText(r.mine.title ?? r.mine.name) : "Empty");
  const tryOn = (r: SlotRow, v: Rival) => hub.edit(`${r.label}: ${stripPobText(v.item.name)}`, () => engine.equipItemRaw(v.item.text!, r.slot));
</script>

<div class="page" data-drop-slot="gear:out">
  <div class="seg" role="group" aria-label="What to look through">
    <button class={{ on: bench.items === "builds" }} onclick={() => (bench.items = "builds")}>What builds wear</button>
    <button class={{ on: bench.items === "all" }} onclick={() => (bench.items = "all")}>Every unique</button>
  </div>
  {#if bench.items === "all"}<UniqueBrowser />
  {:else if !hub.watch || !hub.on.length}
    <MustHave />
    <p class="dim">{!hub.refs.length ? "Your watchlist is empty. Tick a world list above, or add a build on the Watchlists tab." : "Turn the watchlist on and tick a build to compare gear."}</p>
  {:else}
    <header>
      <h2>Your gear against {hub.on.length === 1 ? hub.on[0]!.label : `${hub.on.length} builds`}</h2>
      <p class="dim">Each of their items is tried on your build, so an arrow is about your damage and toughness, not theirs. {gear.busy ? `Measuring, ${gear.progress}%` : `${tally.worse} to improve, ${tally.even} even, ${tally.better} ahead.`}</p>
    </header>
    <h3>Must have</h3>
    <p class="dim">What these builds share at each point of the game, most common first. Bold: at least half of them wear it. A tick means you have it.</p>
    <MustHave />
    <h3>Slot by slot</h3>
    <div class={["rows", { stale: gear.busy }]}>
      {#each gear.rows as r (r.slot)}
        {const on = $derived(open === r.slot)}
        <article>
          <button class="slot" aria-expanded={on} onclick={() => (open = on ? null : r.slot)}>
            <span class={["mark", r.verdict ?? "none", { later: r.later }]} title={title(r)}>{#if r.verdict === "even"}<Icon name="minus" size={14} />{:else if r.verdict}<Icon name={r.verdict === "worse" ? "arrow-down" : "arrow-up"} size={14} />{/if}</span>
            <small>{r.label}</small>
            <span class={["item", (r.mine?.rarity ?? "").toLowerCase()]} role="note" onmouseenter={(e) => r.mine && tip.show(e, () => engine.itemTooltip({ itemId: r.mine!.id, slotName: r.slot }))} onmouseleave={tip.hide}>{name(r)}</span>
            <span class="say">{title(r)}</span>
            {#if r.best && r.verdict === "worse"}<Moves list={r.best.moves} most={2} />{/if}
            <Icon name={on ? "caret-up" : "caret-down"} size={12} />
          </button>
          {#if on}
            <div class="more">
              {#if r.missing.length}
                <h4>What to look for</h4>
                <ul>{#each r.missing as m (m.affix.kind)}<li>{m.affix.line} <Share n={m.by.length} of={hub.on.length} unit="builds" title={m.by.join("\n")} /></li>{/each}</ul>
              {/if}
              <h4>Their items on your build</h4>
              {#each r.rivals as v, i (i)}
                <div class="rival" role="group" aria-label={stripPobText(v.item.name)} onpointerdown={(e) => v.preview && bench.dragItem(e, { name: stripPobText(v.item.name), base: null, rarity: v.item.rarity, slot: r.slot }, (to) => void hub.edit(`${to}: ${stripPobText(v.item.name)}`, () => engine.equipItemRaw(v.item.text!, to)))}>
                  <span class={["who", hub.whose(v.ref)]} title={{ yours: "Yours", app: "From the app", pick: hub.pickTitle }[hub.whose(v.ref)]}>{v.ref.label}</span>
                  <span class={["item", v.item.rarity.toLowerCase()]} role="note" onmouseenter={(e) => v.item.text && tip.item(e, v.item.text, r.slot)} onmouseleave={tip.hide}>{stripPobText(v.item.name)}</span>
                  <span class="res">
                    {#if v.preview}<Moves list={v.moves} most={4} />{#if !v.wearable}<small class="warn">Needs {v.preview.requirementsShort.join(", ")}</small>{/if}{:else}<small>{v.wish ? "A wish from the guide, not a real item" : "Can't be read"}</small>{/if}
                  </span>
                  {#if v.preview}<button class="btn sm" disabled={build.busy > 0} title="Puts a copy in your plan. Undo takes it off again." onclick={() => tryOn(r, v)}>Try on</button>{/if}
                </div>
              {:else}<p class="dim">None of the ticked builds has an item here.</p>{/each}
            </div>
          {/if}
        </article>
      {/each}
    </div>
  {/if}
</div>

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
  .seg + :global(*) {
    margin-top: 14px;
  }
  h3 {
    margin: 18px 0 4px;
    font-size: var(--fs-md);
  }
  .who {
    padding-left: 8px;
    border-left: 3px solid var(--focus);
  }
  .who.app {
    border-color: var(--from-app);
  }
  .who.pick {
    border-color: var(--from-picks);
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
  h4 {
    margin: 6px 0 4px;
    font-size: var(--fs-sm);
  }
  p {
    margin: 4px 0 12px;
    line-height: 1.5;
  }
  article {
    margin-bottom: 6px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-1);
    background: var(--bg-1);
  }
  .stale {
    opacity: 0.6;
  }
  .slot {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 8px 12px;
    border: 0;
    background: transparent;
    color: var(--fg-1);
    font: inherit;
    text-align: left;
    cursor: var(--cursor-pointer, pointer);
  }
  .slot:hover {
    background: var(--bg-hover);
  }
  .slot > small {
    width: 84px;
    flex: none;
    color: var(--fg-3);
  }
  .mark {
    display: grid;
    flex: none;
    place-items: center;
    width: 24px;
    height: 24px;
    border: 2px solid transparent;
    border-radius: 50%;
    color: #111;
  }
  .mark.better {
    background: var(--ok);
  }
  .mark.even {
    background: var(--warn);
  }
  .mark.worse {
    background: var(--bad);
  }
  .mark.later {
    border-color: var(--bad);
    background: transparent;
    color: var(--bad);
  }
  .item {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rare {
    color: var(--c-rare);
  }
  .magic {
    color: var(--c-magic, #8a8aff);
  }
  .unique,
  .relic {
    color: var(--c-unique);
  }
  .say {
    color: var(--fg-3);
  }
  .more {
    padding: 4px 12px 12px 46px;
    border-top: 1px solid var(--line-0);
  }
  ul {
    margin: 0;
    padding-left: 18px;
    line-height: 1.6;
  }
  .rival {
    display: grid;
    grid-template-columns: minmax(90px, 1fr) minmax(110px, 1.3fr) minmax(150px, 2fr) auto;
    align-items: center;
    gap: 10px;
    min-height: 34px;
    border-top: 1px solid var(--line-0);
  }
  .who {
    overflow: hidden;
    color: var(--fg-3);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .res small {
    display: block;
  }
  .warn {
    color: var(--warn);
  }
</style>
