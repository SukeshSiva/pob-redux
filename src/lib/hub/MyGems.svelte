<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import MoreMenu from "$lib/components/MoreMenu.svelte";
  import { engine, type GemInfo, type SocketGroup } from "$lib/engine.svelte";
  import { formatNumber } from "$lib/i18n/format";
  import { build } from "$lib/state/build.svelte";
  import GemChip from "./GemChip.svelte";
  import GemPicker from "./GemPicker.svelte";
  import { hub } from "./hub.svelte";
  import { tip } from "./tip.svelte";

  let picking = $state<{ kind: "skill" | "spirit" | "support"; group?: number } | null>(null);
  let worth = $state<{ group: number; base: number; gems: Record<number, number> } | null>(null);

  const nameOf = (g: GemInfo) => g.nameSpec ?? g.name ?? "Unknown gem";
  const groups = $derived((build.skills?.socketGroups ?? []).filter((g) => g.gems.length && !g.mercenary && g.duplicateOf === undefined));
  const isSpirit = (g: SocketGroup) => g.gems.some((x) => !x.support && hub.facts[nameOf(x)]?.kind === "spirit");
  const skills = $derived([...groups.filter((g) => !isSpirit(g) && !g.source)].sort((a, b) => Number(b.isMainSkill) - Number(a.isMainSkill)));
  const spirits = $derived(groups.filter((g) => isSpirit(g) && !g.source));
  const main = $derived(groups.find((g) => g.isMainSkill)?.index ?? null);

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
  const drop = (g: SocketGroup, x: GemInfo) => hub.edit(`Removed ${nameOf(x)}`, () => (g.gems.length > 1 && x.support ? engine.removeGem(g.index, x.index) : engine.removeSocketGroup(g.index)));
</script>

{#snippet card(g: SocketGroup)}
  <div class={["card", { main: g.isMainSkill, off: !g.enabled }]}>
    {#each g.gems as x (x.index)}
      {const s = $derived(share(g, x))}
      <div class={["gem", { sup: x.support }]}>
        <GemChip name={nameOf(x)} dim={!x.enabled} hover={(e) => tip.show(e, () => engine.gemTooltip(g.index, x.index))} />
        <span class="end">
          {#if s !== null}<span class={["num", s > 0 ? "up" : "down"]} title="What this gem adds to your damage">{s > 0 ? "+" : ""}{formatNumber(s, { maximumFractionDigits: 1 })}%</span>{/if}
          {#if !x.support}
            <span class="lvl num" title="Gem level"><button aria-label="Level down" disabled={(x.level ?? 1) <= 1 || build.busy > 0} onclick={() => step(g, x, -1)}>-</button>{x.level}<button aria-label="Level up" disabled={(x.level ?? 1) >= x.maxLevel || build.busy > 0} onclick={() => step(g, x, 1)}>+</button></span>
          {/if}
          <button class="x" aria-label={`Remove ${nameOf(x)}`} title={x.support ? "Remove" : "Remove this skill and its supports"} disabled={build.busy > 0} onclick={() => drop(g, x)}><Icon name="x" size={11} /></button>
        </span>
      </div>
    {/each}
    {#if picking?.kind === "support" && picking.group === g.index}
      <GemPicker kind="support" group={g.index} onclose={() => (picking = null)} />
    {:else}
      <div class="foot">
        <button class="btn sm ghost" onclick={() => (picking = { kind: "support", group: g.index })}><Icon name="plus" size={11} /> Support</button>
        {#if g.isMainSkill}<span class="tag">Main skill: damage is for this one</span>{:else if !isSpirit(g)}<button class="btn sm ghost" disabled={build.busy > 0} onclick={() => hub.edit(`Main skill: ${nameOf(g.gems.find((x) => !x.support) ?? g.gems[0]!)}`, () => engine.setMainSkill(g.index))}>Make main</button>{/if}
        <MoreMenu label="More" align="end" items={[{ label: g.enabled ? "Switch off" : "Switch on", onclick: () => void hub.edit(g.enabled ? "Switched a skill off" : "Switched a skill on", () => engine.setSocketGroup(g.index, { enabled: !g.enabled })) }]} />
      </div>
    {/if}
  </div>
{/snippet}

<h4>Skill gems</h4>
{#each skills as g (g.index)}{@render card(g)}{/each}
{#if picking?.kind === "skill"}<GemPicker kind="skill" onclose={() => (picking = null)} />{:else}<button class="btn sm" onclick={() => (picking = { kind: "skill" })}><Icon name="plus" size={12} /> Skill gem</button>{/if}

<h4>Spirit gems <span class={["num", (hub.now.SpiritUnreserved ?? 0) < 0 ? "down" : "dim"]}>{formatNumber(hub.now.SpiritUnreserved ?? 0)} spirit free</span></h4>
{#each spirits as g (g.index)}{@render card(g)}{/each}
{#if picking?.kind === "spirit"}<GemPicker kind="spirit" onclose={() => (picking = null)} />{:else}<button class="btn sm" onclick={() => (picking = { kind: "spirit" })}><Icon name="plus" size={12} /> Spirit gem</button>{/if}

<style>
  h4 {
    display: flex;
    justify-content: space-between;
    margin: 6px 0 0;
    font-size: var(--fs-sm);
  }
  h4 span {
    font-weight: 400;
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 8px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-1);
    background: var(--bg-2);
  }
  .card.main {
    border-color: var(--focus);
  }
  .card.off {
    opacity: 0.6;
  }
  .gem {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-height: 26px;
  }
  .sup {
    padding-left: 12px;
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
  .foot {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .foot > :global(:last-child) {
    margin-left: auto;
  }
  .tag {
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  .up {
    color: var(--ok);
  }
  .down {
    color: var(--bad);
  }
</style>
