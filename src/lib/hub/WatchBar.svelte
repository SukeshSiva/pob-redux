<script lang="ts">
  import { build } from "$lib/state/build.svelte";
  import { goTo } from "$lib/state/tabs.svelte";
  import { PAIR, WEATHER, weather } from "$lib/tree/scene";
  import { hub } from "./hub.svelte";
  import { STEPS, type StepMode } from "./steps";
  import type { Reference } from "./types";
  import { world } from "./world.svelte";

  let { view }: { view: "tree" | "skills" | "items" } = $props();
  const HAS_SIMPLE = { tree: "PoB tools", skills: "PoB gem editor", items: "PoB item editor" };
  const full = $derived(!!hub.advanced[view]);
  const others = $derived(hub.shown.length - hub.onTree.length);
  const scale = `linear-gradient(90deg, ${WEATHER.map((c) => `rgb(${c.join(",")})`).join(", ")})`;
  /** Only this build: the world lists step aside too. */
  function solo(id: number) {
    world.set([]);
    hub.only(id);
  }
  const colour = (t: number) => `rgb(${weather(t, PAIR)})`;
  const my = $derived(build.info?.level ?? 1);
</script>

{#snippet own(list: Reference[], name: string, pick: boolean)}
  <div class={["group", { pick }]}>
    <button class="who" title={`Click to ${list.every((r) => r.on) ? "clear" : "tick"} all of these`} onclick={() => hub.all(!list.every((r) => r.on), list)}>{name}</button>
    {#each list as r (r.id)}
      <button class={["chip", { on: r.on }]} aria-pressed={r.on} title="Click to show or hide. Double-click to show only this one." onclick={() => hub.toggle(r.id)} ondblclick={() => solo(r.id)}>{r.label}</button>
    {/each}
  </div>
{/snippet}

<div class="watchbar">
  <label class="onoff"><input type="checkbox" checked={hub.watch} onchange={(e) => hub.setWatch(e.currentTarget.checked)} /> <b>Watchlist</b></label>
  {#if hub.watch}
    {#if hub.yours.length}{@render own(hub.yours, "Yours", false)}{:else}<button class="btn sm" onclick={() => goTo("watch")}>Add your own builds</button>{/if}
    {#if world.styles.length}
      <div class="group app">
        <button class="who" title="Click to tick or clear every world list" onclick={() => hub.allWorld(!world.styles.every((s) => world.isOn(s.key)))}>From the app</button>
        {#each world.styles as s (s.key)}
          <button class={["chip", { on: world.isOn(s.key) }]} aria-pressed={world.isOn(s.key)} title={`What ${s.guides.length} public ${s.guides.length === 1 ? "guide does" : "guides do"} on average: ${s.guides.map((g) => g.author).join(", ")}`} onclick={() => hub.toggleWorld(s.key)}>{s.name}{world.busy === s.key ? "..." : ""}</button>
        {/each}
      </div>
    {/if}
    {#if hub.picked.length}{@render own(hub.picked, hub.pickTitle, true)}{/if}
    {#if hub.shown.length}
      <div class="tools">
        {#if view === "tree"}
          <div class="seg" role="group" aria-label="How the tree shows the watchlist">
            <button class={{ on: hub.look === "heat" }} title="Lines and passives coloured by how many builds take them, with yours ringed" onclick={() => hub.setLook("heat")}>Heatmap</button>
            <button class={{ on: hub.look === "pair" }} title="Two builds on one tree, each in its own colour, and white where they agree" onclick={() => hub.setLook("pair")}>Two builds</button>
            <button class={{ on: hub.look === "counts" }} title="The game's tree, with how many builds take each passive written on it" onclick={() => hub.setLook("counts")}>Build counts</button>
          </div>
        {/if}
        {#if view === "tree" && hub.look === "pair"}
          {#each [0, 1] as const as at (at)}
            <label class="lvl"><i class="sw" style:background={colour(at)}></i>
              <select class="select sm" aria-label={at ? "Second build" : "First build"} value={hub.pairOf[at]} onchange={(e) => hub.setPair(at, Number(e.currentTarget.value))}>{#each hub.pairs as p (p.id)}<option value={p.id}>{p.label}</option>{/each}</select>
            </label>
          {/each}
          <span class="legend"><i class="sw" style:background={colour(0.5)}></i> both</span>
        {/if}
        <div class="steps">
          <select class="select sm" aria-label="How to split the builds" title="Every build is split the same way, whatever parts its author made" value={hub.steps} onchange={(e) => hub.setSteps(e.currentTarget.value as StepMode)}>
            {#each Object.entries(STEPS) as [key, s] (key)}<option value={key}>{s.name}</option>{/each}
          </select>
          <button class={["stone", { on: hub.atMine }]} aria-pressed={hub.atMine} title="Every build cut down to the level yours is" onclick={() => hub.followMine(my)}>My level ({my})</button>
          {#each STEPS[hub.steps].stones as s (s.name)}
            <button class={["stone", { on: !hub.atMine && hub.level === s.level }]} aria-pressed={!hub.atMine && hub.level === s.level} title={s.level === null ? "Each build as it ends up" : `At level ${s.level}`} onclick={() => hub.setLevel(s.level)}>{s.name}</button>
          {/each}
        </div>
        {#if view !== "items"}
          {#if hub.shown.length > 1}
            <label class="legend min" title="Hide what fewer builds take">
              Taken by at least <b>{Math.round(hub.minShare * 100)}%</b>
              <input type="range" min="0" max="100" step="5" value={hub.minShare * 100} style:--scale={scale} oninput={(e) => (hub.minShare = Number(e.currentTarget.value) / 100)} />
            </label>
          {/if}
        {/if}
        {#if hub.refs.some((r) => r.on && r.rank > 1)}
          <label class="lvl" title="On: a build with 5 stars counts five times. Off: every build counts once, and your stars stay as they are."><input type="checkbox" checked={hub.stars} onchange={(e) => hub.setStars(e.currentTarget.checked)} /> My stars count</label>
        {/if}
        {#if view === "tree"}
          <label class="lvl" title="Draws your own passives in white on top, with the other builds faded back"><input type="checkbox" checked={hub.markMine} onchange={(e) => hub.setMark("mine", e.currentTarget.checked)} /> <span class="mine">Where I am</span></label>
          <label class="lvl" title="Draws the passives worth taking next in blue: the ones in the list on the right, tested on your build"><input type="checkbox" checked={hub.markNext} onchange={(e) => hub.setMark("next", e.currentTarget.checked)} /> <span class="next">AI suggested</span></label>
        {/if}
        {#if view === "tree" && hub.heat && !hub.heat.ramp && !hub.markMine}<span class="legend"><i class="me"></i> yours</span>
        {:else if view === "tree" && hub.single}<span class="legend"><i class="g"></i> only they take it <i class="r"></i> only you take it</span>{/if}
        {#if view === "tree" && others}<span class="dim">{others} not shown: older tree or no passives</span>{/if}
      </div>
    {/if}
  {/if}
  <button class="btn sm ghost full" onclick={() => hub.setAdvanced(view, !full)}>{full ? "Simple view" : HAS_SIMPLE[view]}</button>
  {#if !hub.mine}<button class="btn sm primary" onclick={() => hub.setMine(true)}>Open my build</button>{/if}
</div>

<style>
  .watchbar {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--line-1);
    background: var(--bg-1);
    font-size: var(--fs-sm);
  }
  .onoff,
  .lvl,
  .legend {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
  .group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding-left: 8px;
    border-left: 3px solid var(--focus);
    --own: var(--focus);
  }
  .group.app {
    border-color: var(--from-app);
    --own: var(--from-app);
  }
  .group.pick {
    border-color: var(--from-picks);
    --own: var(--from-picks);
  }
  .who {
    padding: 0 4px 0 0;
    border: 0;
    background: transparent;
    color: var(--own);
    font: inherit;
    font-weight: 600;
    cursor: var(--cursor-pointer, pointer);
  }
  .tools {
    flex: 1 1 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 14px;
  }
  .steps {
    flex: 0 1 auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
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
  .mine {
    color: #fff;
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
    max-width: 230px;
    padding: 2px 10px;
    overflow: hidden;
    border: 1px solid var(--line-2);
    border-radius: 12px;
    background: transparent;
    color: var(--fg-3);
    font: inherit;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: var(--cursor-pointer, pointer);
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
    flex: 1 1 260px;
    max-width: 520px;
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
  /* Beside your own builds, so it never takes a line of its own. */
  .full {
    order: 1;
    margin-left: auto;
  }
  .group.app,
  .tools {
    order: 2;
  }
</style>
