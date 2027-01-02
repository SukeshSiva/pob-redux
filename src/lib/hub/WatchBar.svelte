<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { build } from "$lib/state/build.svelte";
  import { goTo } from "$lib/state/tabs.svelte";
  import { PAIR, WEATHER, weather } from "$lib/tree/scene";
  import { bench } from "./bench.svelte";
  import { hub } from "./hub.svelte";
  import { STEPS, type StepMode } from "./steps";
  import type { Reference } from "./types";
  import { world } from "./world.svelte";

  let { view }: { view: "tree" | "skills" | "items" } = $props();
  const HAS_SIMPLE = { tree: "PoB tools", skills: "PoB gem editor", items: "PoB item editor" };
  const full = $derived(!!hub.advanced[view]);
  const others = $derived(hub.shown.length - hub.onTree.length);
  const scale = `linear-gradient(90deg, ${WEATHER.map((c) => `rgb(${c.join(",")})`).join(", ")})`;
  const colour = (t: number) => `rgb(${weather(t, PAIR)})`;
  const my = $derived(build.info?.level ?? 1);
  const MINE = [
    { how: "show", name: "Show", about: "Your passives as the game draws them" },
    { how: "mark", name: "Highlight", about: "Your passives in white on top, with the other builds faded back" },
    { how: "hide", name: "Hide", about: "Leaves your own passives out, so only the builds you ticked show" },
  ] as const;
</script>

{#snippet own(list: Reference[], name: string, kind: string)}
  <span class={["who", kind]}>{name}</span>
  <div class={["chips", kind]}>
    {#each list as r (r.id)}<button class={["chip", { on: r.on }]} aria-pressed={r.on} title={r.label} onclick={() => hub.toggle(r.id)}>{#if r.on}<Icon name="check" size={11} />{/if}<span>{r.label}</span></button>{/each}
  </div>
{/snippet}

<div class="watchbar">
  <div class="head">
    <label class="lvl"><input type="checkbox" checked={hub.watch} onchange={(e) => hub.setWatch(e.currentTarget.checked)} /> <b>Watchlist</b></label>
    {#if hub.watch && hub.tally.of}
      <span class="dim num">{hub.tally.on} of {hub.tally.of} ticked{hub.shown.length > hub.tally.on ? `, ${hub.shown.length} builds` : ""}</span>
      <button class="btn sm ghost" disabled={hub.tally.on === hub.tally.of} onclick={() => hub.everything(true)}>Tick all</button>
      <button class="btn sm ghost" disabled={!hub.tally.on} onclick={() => hub.everything(false)}>Clear all</button>
      <button class="btn sm ghost" aria-expanded={!hub.folded} onclick={() => hub.setFolded(!hub.folded)}>{hub.folded ? "Show the builds" : "Fold the builds"}</button>
    {/if}
    <span class="end">
      <button class="btn sm ghost" onclick={() => hub.setAdvanced(view, !full)}>{full ? "Simple view" : HAS_SIMPLE[view]}</button>
      {#if !hub.mine}<button class="btn sm primary" onclick={() => hub.setMine(true)}>Open my build</button>{/if}
    </span>
  </div>
  <div class="rows">
    {#if hub.watch && !hub.folded}
      {#if hub.yours.length}{@render own(hub.yours, "Yours", "")}{:else}<span class="who">Yours</span><div><button class="btn sm" onclick={() => goTo("watch")}>Add your own builds</button></div>{/if}
      {#if world.styles.length}
        <span class="who app">From the app</span>
        <div class="chips app">
          {#each world.styles as s (s.key)}<button class={["chip", { on: world.isOn(s.key) }]} aria-pressed={world.isOn(s.key)} title={`What ${s.guides.length} public ${s.guides.length === 1 ? "guide does" : "guides do"} on average: ${s.guides.map((g) => g.author).join(", ")}`} onclick={() => hub.toggleWorld(s.key)}>{#if world.isOn(s.key)}<Icon name="check" size={11} />{/if}<span>{s.name}{world.busy === s.key ? "..." : ""}</span></button>{/each}
        </div>
      {/if}
      {#if hub.picked.length}{@render own(hub.picked, "Top picks", "pick")}{/if}
    {/if}
    {#if view === "tree"}
      <span class="who tool">My tree</span>
      <div class="line">
        {#if !hub.bare}<span class="seg" role="group" aria-label="How your own passives show">{#each MINE as x (x.how)}<button class={{ on: hub.myTree === x.how }} aria-pressed={hub.myTree === x.how} title={x.about} onclick={() => hub.setMyTree(x.how)}>{x.name}</button>{/each}</span>{/if}
        <button class={["stone", { on: hub.bare }]} aria-pressed={hub.bare} title="The skill tree as the game ships it: no builds, no marks and not your own passives. Press again to bring everything back." onclick={() => (hub.bare = !hub.bare)}>Empty tree</button>
      </div>
    {/if}
    {#if hub.watch && hub.shown.length && !(view === "tree" && hub.bare) && !(view === "items" && bench.items === "loot")}
      {#if view === "tree"}
        <span class="who tool">Their trees</span>
        <div class="line">
          <div class="seg" role="group" aria-label="How the tree shows the watchlist">
            <button class={{ on: hub.look === "heat" }} title="Lines and passives coloured by how many builds take them, with yours ringed" onclick={() => hub.setLook("heat")}>Heatmap</button>
            <button class={{ on: hub.look === "pair" }} title="Two builds on one tree, each in its own colour, and white where they agree" onclick={() => hub.setLook("pair")}>Two builds</button>
            <button class={{ on: hub.look === "counts" }} title="The game's tree, with how many builds take each passive written on it" onclick={() => hub.setLook("counts")}>Build counts</button>
          </div>
          {#if hub.look === "pair"}
          {#each [0, 1] as const as at (at)}
            <label class="lvl"><i class="sw" style:background={colour(at)}></i>
              <select class="select sm" aria-label={at ? "Second build" : "First build"} value={hub.pairOf[at]} onchange={(e) => hub.setPair(at, Number(e.currentTarget.value))}>{#each hub.pairs as p (p.id)}<option value={p.id}>{p.label}</option>{/each}</select>
            </label>
          {/each}
          <span class="legend"><i class="sw" style:background={colour(0.5)}></i> both</span>
          {/if}
          <label class="lvl" title="Draws the passives worth taking next in blue: the ones in the list on the right, tested on your build"><input type="checkbox" checked={hub.markNext} onchange={(e) => hub.setNext(e.currentTarget.checked)} /> <span class="next">AI suggested</span></label>
        {#if view === "tree" && hub.heat && !hub.heat.ramp && hub.myTree === "show"}<span class="legend"><i class="me"></i> yours</span>
        {:else if view === "tree" && hub.single}<span class="legend"><i class="g"></i> {hub.hideMine ? "they take it" : "only they take it"}{#if !hub.hideMine}<i class="r"></i> only you take it{/if}</span>{/if}
        {#if view === "tree" && others}<span class="dim">{others} not shown: older tree or no passives</span>{/if}
        </div>
      {/if}
      <span class="who tool">Show up to</span>
      <div class="line steps">
          <select class="select sm" aria-label="How to split the builds" title="Every build is split the same way, whatever parts its author made" value={hub.steps} onchange={(e) => hub.setSteps(e.currentTarget.value as StepMode)}>
            {#each Object.entries(STEPS) as [key, s] (key)}<option value={key}>{s.name}</option>{/each}
          </select>
          <button class={["stone", { on: hub.atMine }]} aria-pressed={hub.atMine} title="Every build cut down to the level yours is" onclick={() => hub.followMine(my)}>My level ({my})</button>
          {#each STEPS[hub.steps].stones as s (s.name)}
            <button class={["stone", { on: !hub.atMine && hub.level === s.level }]} aria-pressed={!hub.atMine && hub.level === s.level} title={s.level === null ? "Each build as it ends up" : `At level ${s.level}`} onclick={() => hub.setLevel(s.level)}>{s.name}</button>
          {/each}
      </div>
      {#if (view !== "items" && hub.shown.length > 1) || hub.refs.some((r) => r.on && r.rank > 1)}
        <span class="who tool">{view !== "items" && hub.shown.length > 1 ? "Taken by" : "Stars"}</span>
        <div class="line">
          {#if view !== "items" && hub.shown.length > 1}<span>at least</span><span class="min" title="Hide what fewer builds take"><b>{Math.round(hub.minShare * 100)}%</b>
            <input type="range" min="0" max="100" step="5" aria-label="Taken by at least" value={hub.minShare * 100} style:--scale={scale} oninput={(e) => (hub.minShare = Number(e.currentTarget.value) / 100)} /></span>{/if}
          {#if hub.refs.some((r) => r.on && r.rank > 1)}
          <label class="lvl" title="On: a build with 3 stars counts like 3 builds. That decides the colours, the order of every list, the 'Taken by at least' slider and a little of what is suggested. The counts themselves, such as 3 of 4, always count each build once. Off: all builds weigh the same."><input type="checkbox" checked={hub.stars} onchange={(e) => hub.setStars(e.currentTarget.checked)} /> My stars count</label>
          {/if}
        </div>
      {/if}
    {/if}
  </div>
</div>

<style>
  .watchbar {
    container-type: inline-size;
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--line-1);
    background: var(--bg-1);
    font-size: var(--fs-sm);
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
  }
  .end {
    display: inline-flex;
    gap: 6px;
    margin-left: auto;
  }
  .lvl,
  .legend {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
  /* Names in one column and chips in the next, so every row starts at the same place. */
  .rows {
    display: grid;
    grid-template-columns: 112px minmax(0, 1fr);
    align-items: center;
    gap: 6px 12px;
  }
  .who {
    padding-left: 8px;
    border-left: 3px solid var(--focus);
    color: var(--focus);
    font-weight: 600;
    line-height: 24px;
  }
  .who.tool {
    border-color: transparent;
    color: var(--fg-2);
    font-weight: 500;
  }
  .rows > .who {
    align-self: start;
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    min-height: 28px;
  }
  .line.steps {
    gap: 4px;
  }
  .who.app {
    border-color: var(--from-app);
    color: var(--from-app);
  }
  .who.pick {
    border-color: var(--from-picks);
    color: var(--from-picks);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    --own: var(--focus);
  }
  .chips.app {
    --own: var(--from-app);
  }
  .chips.pick {
    --own: var(--from-picks);
  }
  .stone {
    min-width: 30px;
    padding: 3px 9px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
    background: transparent;
    color: var(--fg-2);
    font: inherit;
    cursor: var(--cursor-pointer, pointer);
  }
  .stone:hover {
    color: var(--fg-0);
  }
  .stone.on {
    border-color: var(--focus);
    background: var(--bg-active);
    color: var(--fg-0);
    font-weight: 600;
  }
  .next {
    color: #4aa8ff;
    font-weight: 600;
  }
  .seg {
    display: inline-flex;
    overflow: hidden;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
  }
  .seg button {
    padding: 3px 10px;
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
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: 260px;
    height: 24px;
    padding: 0 10px;
    border: 1px solid var(--line-2);
    border-radius: 12px;
    background: transparent;
    color: var(--fg-2);
    font: inherit;
    cursor: var(--cursor-pointer, pointer);
  }
  .chip span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chip:hover {
    color: var(--fg-0);
  }
  .chip.on {
    border-color: var(--own);
    background: var(--bg-3);
    color: var(--fg-0);
  }
  .sw {
    width: 12px;
    height: 12px;
    border-radius: 3px;
  }
  .lvl .select {
    max-width: 190px;
  }
  .min {
    display: inline-flex;
    flex: 1 1 220px;
    align-items: center;
    gap: 10px;
    max-width: 420px;
  }
  .min b {
    min-width: 4ch;
  }
  .min input {
    flex: 1;
    height: 6px;
    appearance: none;
    border-radius: 3px;
    background: var(--scale);
  }
  .min input::-webkit-slider-thumb {
    width: 14px;
    height: 14px;
    appearance: none;
    border: 2px solid var(--bg-0);
    border-radius: 50%;
    background: var(--fg-0);
  }
  .me {
    border: 2px solid #fff;
  }
  .legend i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .g {
    background: var(--ok);
  }
  .r {
    background: var(--bad);
  }
  /* A narrow middle column: each name goes above its choices. */
  @container (max-width: 400px) {
    .rows {
      grid-template-columns: minmax(0, 1fr);
      gap: 4px;
    }
    .line,
    .line .seg {
      flex-wrap: wrap;
    }
  }
</style>
