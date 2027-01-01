<script lang="ts">
  import { engine, type ConfigOption } from "$lib/engine.svelte";
  import ConfigRewards from "$lib/config/ConfigRewards.svelte";
  import { configData as data, listLabel } from "$lib/config/data.svelte";
  import { build } from "$lib/state/build.svelte";
  import { goTo } from "$lib/state/tabs.svelte";
  import { ENEMIES, short } from "./fight";
  import { hub } from "./hub.svelte";

  /** What the numbers assume: who you fight, and what is going on while you do. */
  data.use();
  const option = (v: string) => data.options.find((o) => o.var === v);
  const enemy = $derived(option("enemyIsBoss"));
  const now = $derived(String(data.config.enemyIsBoss ?? enemy?.defaultState ?? "None"));
  const penalty = $derived(option("resistancePenalty"));
  const on = (o: ConfigOption) => data.config[o.var] === true;
  // Only what this build can make use of, and whatever is already on.
  const switches = (section: string) => data.options.filter((o) => o.section === section && o.type === "check" && (on(o) || !data.visibility || data.visibility[o.var]));
  const sides = $derived([
    { name: "You", list: switches("When In Combat") },
    { name: "The enemy", list: switches("For Effective DPS") },
  ].filter((s) => s.list.length));
  const rewards = $derived(data.rewards?.rewards ?? []);
  const set = (what: string, o: ConfigOption, value: unknown) => hub.edit(what, () => engine.setConfig(o.var, value));
</script>

<div class="fight" inert={build.busy > 0}>
  {#if enemy?.list}
    <div class="seg" role="group" aria-label="Who you fight">
      {#each enemy.list as e (e.val)}
        {const about = $derived(ENEMIES[String(e.val)])}
        <button class={{ on: now === String(e.val) }} aria-pressed={now === String(e.val)} title={about?.about} onclick={() => hub.edit(`Fighting: ${about?.name ?? listLabel(e.label)}`, () => engine.setEnemy({ boss: String(e.val) }))}>{about?.name ?? listLabel(e.label)}</button>
      {/each}
    </div>
  {/if}
  {#each sides as s (s.name)}
    <details>
      <summary>{s.name}{#if s.list.some(on)}: <b>{s.list.filter(on).map((o) => short(o.label ?? o.var)).join(", ")}</b>{:else}<span class="dim">: nothing special</span>{/if}</summary>
      <div class="chips">{#each s.list as o (o)}<button class={["chip", { on: on(o) }]} aria-pressed={on(o)} title={o.label ?? undefined} onclick={() => set(`${short(o.label ?? o.var)} ${on(o) ? "off" : "on"}`, o, on(o) ? null : true)}>{short(o.label ?? o.var)}</button>{/each}</div>
    </details>
  {/each}
  {#if penalty?.list}
    <label title="The game lowers your elemental resistances as you finish acts">Resistance penalty
      <select class="select sm" value={String(data.config.resistancePenalty ?? penalty.defaultState ?? "")} onchange={(e) => { const at = penalty.list!.find((x) => String(x.val) === e.currentTarget.value); if (at) void set("Resistance penalty", penalty, at.val); }}>{#each penalty.list as x (x.val)}<option value={String(x.val)}>{listLabel(x.label)}</option>{/each}</select>
    </label>
  {/if}
  {#if rewards.length}<details><summary>Campaign bonuses: <b>{rewards.filter((r) => r.taken).length} of {rewards.length}</b></summary><ConfigRewards /></details>{/if}
  <button class="link" onclick={() => goTo("config")}>Every setting</button>
</div>

<style>
  .fight {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }
  .seg {
    display: flex;
    flex-wrap: wrap;
    overflow: hidden;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
  }
  button {
    border: 0;
    background: transparent;
    color: var(--fg-2);
    font: inherit;
    cursor: var(--cursor-pointer, pointer);
  }
  .seg button {
    padding: 5px 10px;
  }
  button:hover,
  button.on {
    color: var(--fg-0);
  }
  .seg .on {
    background: var(--bg-active);
    font-weight: 600;
  }
  details {
    width: 100%;
  }
  summary {
    cursor: var(--cursor-pointer, pointer);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
  }
  .chip {
    padding: 3px 11px;
    border: 1px solid var(--line-2);
    border-radius: 13px;
  }
  .chip.on {
    border-color: var(--focus);
    background: var(--bg-active);
  }
  label {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .link {
    padding: 0;
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }
</style>
