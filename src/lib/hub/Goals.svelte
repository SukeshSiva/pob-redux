<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { engine } from "$lib/engine.svelte";
  import { formatNumber } from "$lib/i18n/format";
  import { stripPobText } from "$lib/pobtext";
  import { build } from "$lib/state/build.svelte";
  import { goTo } from "$lib/state/tabs.svelte";
  import { goals, type Closer } from "./aims.svelte";
  import { hub } from "./hub.svelte";
  import Why from "./Why.svelte";
  import { closerWhy } from "./why";

  const n = (v: number) => formatNumber(v, { maximumFractionDigits: 0 });
  $effect(() => {
    void build.rev;
    void build.info?.generation;
    void goals.read();
  });
  // The advice is about the build as it was, so a change asks for it again.
  let seen = "";
  let again: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const now = `${build.info?.generation}:${build.rev}`;
    const stale = seen && seen !== now;
    seen = now;
    if (!stale || !untrack(() => goals.open)) return;
    goals.drop();
    again = setTimeout(() => goals.open && void goals.close(goals.open), 600);
    return () => clearTimeout(again);
  });
  const use = (c: Closer) => (c.node ? hub.takePath(`Took ${c.text}`, c.node.path) : hub.edit(`Tried on ${stripPobText(c.item!.name)}`, () => engine.equipItemRaw(c.item!.text, c.item!.slot)));
</script>

{#each goals.list as g (g.stat)}
  {const on = $derived(goals.open === g.stat)}
  <div class={["goal", { met: g.met }]}>
    <div class="top">
      <b>{g.label}</b>
      <span class="num">{n(g.have)}{g.unit} of <input class="input num" type="number" min="1" value={g.want} aria-label={`Goal for ${g.label}`} onchange={(e) => goals.change(g.stat, Number(e.currentTarget.value))} />{g.unit}</span>
      {#if g.met}<span class="ok" title="Reached"><Icon name="check" size={13} /></span>{:else}<button class="btn sm" aria-expanded={on} onclick={() => goals.show(on ? null : g.stat)}>{on ? "Hide" : "What helps"}</button>{/if}
      <button class="btn sm ghost icon" title="Remove this goal" aria-label={`Remove the goal for ${g.label}`} onclick={() => goals.remove(g.stat)}><Icon name="x" size={11} /></button>
    </div>
    <i class="bar"><i style:width="{Math.max(0, Math.min(100, (g.have / g.want) * 100))}%"></i></i>
    {#if on && !g.met}
      <p class="dim">{goals.busy ? "Trying passives and gear on your build" : goals.closers.length ? `${n(g.want - g.have)}${g.unit} to go. Each of these was tried on your build:` : "No passive within 4 points and no item on your watchlist raises this."}</p>
      {#each goals.closers as c, i (i)}
        <div class="closer">
          <span class="up num">+{formatNumber(c.adds, { maximumFractionDigits: c.adds < 10 ? 1 : 0 })}{g.unit}</span>
          {#if c.node}<button class="link" onclick={() => goTo("tree", { view: "tree", node: c.node!.id, name: c.text })}>{c.text}</button>{:else}<span>{stripPobText(c.text)}</span>{/if}
          <small>{c.cost}</small>
          <button class="btn sm" disabled={build.busy > 0} onclick={() => use(c)}>{c.node ? "Take" : "Try on"}</button>
        </div>
        <Why text={closerWhy({ ...c, text: stripPobText(c.text), cost: c.points }, goals.closers.map((x) => ({ ...x, text: stripPobText(x.text), cost: x.points })), g.want - g.have, g.unit)} open={i === 0} />
      {/each}
    {/if}
  </div>
{:else}<p class="dim">Pick a number to reach, and the app shows what gets you there.</p>{/each}
{#if goals.more.length}
  <select class="select sm add" aria-label="Add a goal" value="" onchange={(e) => { goals.add(e.currentTarget.value); e.currentTarget.value = ""; }}>
    <option value="" disabled>Add a goal</option>
    {#each goals.more as g (g.stat)}<option value={g.stat}>{g.label}</option>{/each}
  </select>
{/if}

<style>
  .goal {
    padding: 4px 0 8px;
    border-bottom: 1px solid var(--line-0);
  }
  .top {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .top b {
    flex: 1;
  }
  .top span {
    white-space: nowrap;
  }
  .top .input {
    width: 72px;
    text-align: right;
  }
  .bar {
    display: block;
    height: 6px;
    margin-top: 6px;
    overflow: hidden;
    border-radius: 3px;
    background: var(--bg-3);
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--warn);
  }
  .met .bar i {
    background: var(--ok);
  }
  .ok,
  .up {
    color: var(--ok);
  }
  p {
    margin: 8px 0 4px;
  }
  .closer {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 30px;
  }
  .closer .up {
    min-width: 52px;
  }
  .closer small {
    flex: 1;
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  .link {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--fg-0);
    font: inherit;
    font-weight: 600;
    text-align: left;
    cursor: var(--cursor-pointer, pointer);
  }
  .link:hover {
    text-decoration: underline;
  }
  .add {
    align-self: flex-start;
    margin-top: 4px;
  }
</style>
