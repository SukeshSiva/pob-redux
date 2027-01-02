<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import MoreMenu from "$lib/components/MoreMenu.svelte";
  import { engine, type GemInfo, type SocketGroup } from "$lib/engine.svelte";
  import { formatNumber } from "$lib/i18n/format";
  import { canDrop, itemDrag } from "$lib/item-drag.svelte";
  import { build } from "$lib/state/build.svelte";
  import { gameLocale } from "$lib/state/game-locale.svelte";
  import { bench, inside, lead, nameOf } from "./bench.svelte";
  import GemChip from "./GemChip.svelte";
  import { hub } from "./hub.svelte";
  import { MOST, opener, row } from "./sockets";
  import { gemArt, tip } from "./tip.svelte";

  let worth = $state<{ group: number; base: number; gems: Record<number, number> } | null>(null);

  const title = (g: SocketGroup) => nameOf(lead(g));
  const skills = $derived(hub.inOrder(bench.groups.filter((g) => !bench.isSpirit(g)).sort((a, b) => Number(b.isMainSkill) - Number(a.isMainSkill) || Number(!!a.source) - Number(!!b.source)), title));
  const spirits = $derived(hub.inOrder(bench.groups.filter(bench.isSpirit), title));
  const listOf = (g: SocketGroup) => (bench.isSpirit(g) ? spirits : skills).map(title);
  function shift(g: SocketGroup, by: number) {
    const all = listOf(g);
    const onto = all[all.indexOf(title(g)) + by];
    if (onto) hub.reorder(all, title(g), onto);
  }
  /** Which edge the moved skill would land on. */
  const edge = (g: SocketGroup) => {
    const name = drag?.from?.slice(6) ?? "";
    return listOf(g).indexOf(name) < listOf(g).indexOf(title(g)) ? "below" : "above";
  };
  const main = $derived(bench.groups.find((g) => g.isMainSkill)?.index ?? null);
  $effect(() => gemArt.want(bench.groups.flatMap((g) => g.gems.map(nameOf))));

  // What each gem of the main skill adds, measured by switching it off.
  $effect(() => {
    void build.rev;
    const group = main;
    if (group === null) return;
    let live = true;
    const t = setTimeout(async () => {
      const r = await engine.gemToggleDps(group).catch(() => null);
      if (live) worth = r && { group, base: r.base, gems: Object.fromEntries(r.gems.map((g) => [g.index, g.worth])) };
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  });
  const share = (g: SocketGroup, x: GemInfo) => {
    if (!x.support || worth?.group !== g.index || !worth.base) return null;
    const v = ((worth.gems[x.index] ?? 0) / worth.base) * 100;
    return Math.abs(v) < 0.1 ? null : v;
  };
  const step = (g: SocketGroup, x: GemInfo, by: number) => hub.edit(`${nameOf(x)} to level ${(x.level ?? 1) + by}`, () => engine.setGem(g.index, x.index, { level: (x.level ?? 1) + by }));

  const drag = $derived(itemDrag.current);
  const takes = (slot: string) => !!drag && canDrop(drag, slot);
  const over = (slot: string) => drag?.over === slot && takes(slot);
  function key(e: KeyboardEvent, g: SocketGroup, x: GemInfo) {
    if (e.key !== "Delete" && e.key !== "Backspace") return;
    e.preventDefault();
    void bench.take(g, x);
  }
</script>

{#snippet card(g: SocketGroup)}
  {const x = $derived(lead(g))}
  {const own = $derived(inside(g))}
  {const open = $derived(bench.open(g))}
  {const spot = $derived(bench.spot(drag, nameOf(x)))}
  <div class={["card", spot && over(spot) && edge(g), { main: g.isMainSkill, off: !g.enabled, takes: takes(`gem:${g.index}`), over: over(`gem:${g.index}`) }]} data-drop-slot={spot ?? `gem:${g.index}`}>
    <div class="top" role="group" aria-label={nameOf(x)} title="Drag to put it where you like" onpointerdown={(e) => !(e.target as HTMLElement).closest("button") && bench.dragSkill(e, nameOf(x), listOf(g), g.source ? undefined : () => void bench.take(g, x))}>
      <GemChip name={nameOf(x)} dim={!x.enabled} hover={(e) => tip.show(e, () => engine.gemTooltip(g.index, x.index))} />
      <span class="end">
        <span class="lvl num" title="Gem level"><button aria-label="Level down" disabled={(x.level ?? 1) <= 1 || build.busy > 0 || !!g.source} onclick={() => step(g, x, -1)}>-</button>{x.level}<button aria-label="Level up" disabled={(x.level ?? 1) >= x.maxLevel || build.busy > 0 || !!g.source} onclick={() => step(g, x, 1)}>+</button></span>
        {#if !g.source}<button class="x" aria-label={`Remove ${nameOf(x)}`} title="Remove this skill and its supports" disabled={build.busy > 0} onclick={() => bench.take(g, x)}><Icon name="x" size={11} /></button>{/if}
      </span>
    </div>
    <div class="sockets">
      {#each row(own, open.count) as s (s.nth)}
        {const slot = $derived(`gem:${g.index}:${s.nth - 1}`)}
        {const needs = $derived(s.locked ? `Locked${opener(s.nth) ? `: a ${opener(s.nth)} opens it` : ""}` : "")}
        <div class={["socket", { locked: s.locked, over: over(slot) }]} data-drop-slot={spot ?? slot}>
          {#if s.gem}
            {const v = $derived(share(g, s.gem))}
            <button class={["hole full", { dim: !s.gem.enabled }]} disabled={build.busy > 0} aria-label={`${nameOf(s.gem)}. Click to swap, Delete to remove${needs && `. ${needs}`}`} onpointerdown={(e) => bench.dragGem(e, nameOf(s.gem!), { group: g, gem: s.gem! })} onkeydown={(e) => key(e, g, s.gem!)} onmouseenter={(e) => tip.show(e, () => engine.gemTooltip(g.index, s.gem!.index))} onmouseleave={tip.hide} onclick={() => bench.browse("support", g.index, s.locked)}>
              {#if gemArt.urls[nameOf(s.gem)]}<img src={gemArt.urls[nameOf(s.gem)]} alt="" />{/if}
              {#if s.locked}<span class="lock" title={needs}><Icon name="lock-simple" size={10} /></span>{/if}
            </button>
            <button class="off-x" aria-label={`Remove ${nameOf(s.gem)}`} title="Remove" disabled={build.busy > 0} onclick={() => bench.take(g, s.gem!)}><Icon name="x" size={9} /></button>
            <span class="name">{gameLocale.gem(nameOf(s.gem))}</span>
            {#if v !== null}<span class={["num worth", v > 0 ? "up" : "down"]} title="What this gem adds to your damage">{v > 0 ? "+" : ""}{formatNumber(v, { maximumFractionDigits: v < 10 ? 1 : 0 })}%</span>{/if}
          {:else}
            <button class="hole" title={s.locked ? `${needs}. Click to plan a gem for it already, or drop one here.` : "Open socket: click to pick a support, or drop one here"} aria-label={s.locked ? `Plan a gem for socket ${s.nth} of ${nameOf(x)}. ${needs}` : `Open socket ${s.nth} of ${nameOf(x)}`} onclick={() => bench.browse("support", g.index, s.locked)}><Icon name="plus" size={12} />{#if s.locked}<span class="lock"><Icon name="lock-simple" size={10} /></span>{/if}</button>
            <span class="name">{s.locked ? "Plan" : "Open"}</span>
          {/if}
        </div>
      {/each}
    </div>
    <div class="foot">
      <small title={open.own ? "As it is in the game" : "You don't have this gem yet: this is what it comes with at its level"}>{Math.min(own.length, open.count)} of {open.count} open used{own.length > open.count ? `, ${own.length - open.count} planned for a locked one` : open.count < MOST ? `, ${MOST - open.count} to unlock` : ""}</small>
      {#if g.isMainSkill}<span class="tag">Main skill</span>{:else if !bench.isSpirit(g)}<button class="btn sm ghost" title="Measure damage on this skill" disabled={build.busy > 0} onclick={() => hub.edit(`Main skill: ${nameOf(x)}`, () => engine.setMainSkill(g.index))}>Make main</button>{/if}
      <MoreMenu label="More" align="end" items={[{ label: "Move up", disabled: listOf(g)[0] === nameOf(x), onclick: () => shift(g, -1) }, { label: "Move down", disabled: listOf(g).at(-1) === nameOf(x), onclick: () => shift(g, 1) }, { label: g.enabled ? "Switch off" : "Switch on", onclick: () => void hub.edit(g.enabled ? "Switched a skill off" : "Switched a skill on", () => engine.setSocketGroup(g.index, { enabled: !g.enabled })) }]} />
    </div>
  </div>
{/snippet}

<div class={["zone", { takes: takes("gem:new"), over: over("gem:new") }]} data-drop-slot="gem:new">
  <h4>Skill gems <button class="btn sm" onclick={() => bench.browse("skill")}><Icon name="plus" size={12} /> Add</button></h4>
  {#each skills as g (g.index)}{@render card(g)}{:else}<p class="dim">Drag a skill gem here to start.</p>{/each}
  <h4>Spirit gems <span class={["num", (hub.now.SpiritUnreserved ?? 0) < 0 ? "down" : "dim"]}>{formatNumber(hub.now.SpiritUnreserved ?? 0)} spirit free</span> <button class="btn sm" onclick={() => bench.browse("spirit")}><Icon name="plus" size={12} /> Add</button></h4>
  {#each spirits as g (g.index)}{@render card(g)}{:else}<p class="dim">None yet.</p>{/each}
</div>

<style>
  .zone {
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-radius: var(--r-1);
    outline: 1px dashed transparent;
    outline-offset: 4px;
  }
  .takes {
    outline-color: var(--focus);
  }
  .over {
    background: var(--bg-3);
  }
  h4 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 6px 0 0;
    font-size: var(--fs-sm);
  }
  h4 span {
    font-weight: 400;
  }
  h4 .btn {
    margin-left: auto;
  }
  p {
    margin: 0;
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-1);
    outline: 1px dashed transparent;
    background: var(--bg-2);
  }
  .card.main {
    border-color: var(--focus);
  }
  .card.takes {
    outline-color: var(--ok);
  }
  .card.off {
    opacity: 0.6;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-height: 26px;
    cursor: grab;
  }
  .end {
    display: flex;
    flex: none;
    align-items: center;
    gap: 6px;
    font-size: var(--fs-xs);
  }
  .lvl {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .lvl button,
  .x {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border: 1px solid var(--line-1);
    border-radius: 4px;
    background: transparent;
    color: var(--fg-2);
    cursor: var(--cursor-pointer, pointer);
  }
  .x {
    border-color: transparent;
  }
  .x:hover:not(:disabled) {
    color: var(--bad);
  }
  .sockets {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 4px;
  }
  .socket {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    min-width: 0;
    padding: 2px 0;
    border-radius: var(--r-1);
  }
  .hole {
    position: relative;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border: 1.5px dashed var(--focus);
    border-radius: 50%;
    background: var(--bg-1);
    color: var(--focus);
    cursor: var(--cursor-pointer, pointer);
  }
  .hole.full {
    border: 1.5px solid var(--line-2);
    cursor: grab;
  }
  .hole:hover:not(:disabled) {
    border-color: var(--fg-1);
  }
  .hole img {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    pointer-events: none;
  }
  .hole.dim {
    opacity: 0.5;
  }
  .above {
    box-shadow: 0 -3px 0 var(--focus);
  }
  .below {
    box-shadow: 0 3px 0 var(--focus);
  }
  .locked .hole:not(.full) {
    border-color: var(--warn);
    color: var(--warn);
  }
  .locked .hole.full {
    border-color: var(--warn);
  }
  .locked .hole img {
    filter: grayscale(0.8);
    opacity: 0.7;
  }
  .lock {
    position: absolute;
    right: -4px;
    bottom: -4px;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--bg-3);
    color: var(--warn);
  }
  .off-x {
    position: absolute;
    top: 0;
    right: 4px;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    padding: 0;
    border: 1px solid var(--line-2);
    border-radius: 50%;
    background: var(--bg-3);
    color: var(--fg-1);
    opacity: 0;
    cursor: var(--cursor-pointer, pointer);
  }
  .socket:hover .off-x,
  .off-x:focus-visible {
    opacity: 1;
  }
  .off-x:hover {
    color: var(--bad);
  }
  .name {
    display: -webkit-box;
    /* Long single words such as Momentum may use the gap between two sockets. */
    max-width: calc(100% + 10px);
    overflow: hidden;
    color: var(--fg-1);
    font-size: 11.5px;
    line-height: 1.2;
    text-align: center;
    margin: 0 -5px;
    letter-spacing: -0.02em;
    overflow-wrap: break-word;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
  .locked .name {
    color: var(--fg-2);
  }
  .worth {
    font-size: 12px;
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .foot small {
    margin-right: auto;
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  .tag {
    color: var(--focus);
    font-size: var(--fs-xs);
  }
  .up {
    color: var(--ok);
  }
  .down {
    color: var(--bad);
  }
</style>
