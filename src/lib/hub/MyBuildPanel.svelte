<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { formatNumber } from "$lib/i18n/format";
  import { build } from "$lib/state/build.svelte";
  import { enhance } from "./enhance.svelte";
  import { hub, moves, type Numbers } from "./hub.svelte";
  import MainSkill from "./MainSkill.svelte";
  import Moves from "./Moves.svelte";
  import MyGear from "./MyGear.svelte";
  import MyGems from "./MyGems.svelte";
  import NextPicks from "./NextPicks.svelte";

  let copying = $state<string | null>(null);
  let history = $state(false);
  const locked = $derived(!!enhance.step);
  const spare = $derived(hub.spare);
  const last = $derived(hub.changes[0] ?? null);
  const big = (v: number | undefined) => formatNumber(v ?? 0, { maximumFractionDigits: 0 });
  /** Against the character as last read from the game. */
  const total = $derived.by(() => {
    const was = Object.fromEntries((hub.character?.stats ?? []).map((s) => [s.stat, s.value])) as Numbers;
    if (hub.inGame || !was.CombinedDPS) return null;
    const known = Object.fromEntries(Object.entries(hub.now).filter(([k]) => k in was));
    return moves(was, known).filter((m) => ["Damage", "Toughness", "Life"].includes(m.label));
  });

  const first = () => hub.nextName(hub.project ? "Version 1" : `${hub.character?.name} build`);
  async function copy() {
    const name = copying?.trim();
    if (!name) return;
    if (await hub.create(name, "open")) copying = null;
  }
</script>

<aside class="mine">
  <header>
    <div class="title">
      <b>{hub.inGame ? `${hub.character?.name} in game` : (hub.base?.name ?? build.info?.name ?? "My build")}</b>
      <small>{hub.inGame ? "Your character right now" : hub.project ? `${hub.project} · ` : ""}{hub.inGame ? "" : hub.enhanced ? "AI enhanced version" : build.info?.unsaved ? "Not saved yet" : "Saved"}</small>
    </div>
    <button class="btn sm ghost" aria-label="Fold My build away" title="Fold away" onclick={() => hub.setMine(false)}><Icon name="caret-right" size={13} /></button>
  </header>

  {#if hub.inGame}
    <div class="note">
      <p>Your character is open. Start a build of your own to plan ahead; the game copy stays as it is.</p>
      <div class="actions">
        <button class="btn sm primary" disabled={!!hub.busy} onclick={() => hub.create(first(), "open")}>Start from where I am</button>
        <button class="btn sm" disabled={!!hub.busy} title="Your class and level, with nothing taken and nothing worn" onclick={() => hub.create(first(), "blank")}>Start from scratch</button>
      </div>
    </div>
  {:else}
    <div class="actions">
      <button class="btn sm" disabled={!build.info?.unsaved || locked} onclick={() => build.save()}>Save</button>
      {#if copying === null}
        <button class="btn sm" disabled={!!hub.busy || locked} title="Keep this version and go on in a copy with its own name" onclick={() => (copying = hub.nextName(hub.base?.name ?? "My build"))}>Save as new version</button>
      {:else}
        <form onsubmit={(e) => { e.preventDefault(); void copy(); }}><input class="input" bind:value={copying} aria-label="Name of the new version" {@attach (el: HTMLInputElement) => el.select()} onkeydown={(e) => e.key === "Escape" && (copying = null)} /><button class="btn sm primary">Save</button></form>
      {/if}
    </div>
    <button class="btn sm ghost left" disabled={!!hub.busy || locked || !hub.plan || hub.inPlanner} title="Your character has one file in the game's own Build Planner. It holds the whole build, with the level each part is for, and follows every change you make here." onclick={() => hub.sendToGame()}>{hub.inPlanner ? "In the game, follows every change" : hub.planned ? `Show this in the game instead of ${hub.planned.project ? `${hub.planned.project}, ` : ""}${hub.planned.name}` : "Show this build in the game"}</button>
    {#if hub.base}
      <div class="seg flip" role="group" aria-label="Which version">
        <button class={{ on: !hub.enhanced }} disabled={locked || !!hub.busy} onclick={() => enhance.flip("mine")}>Mine</button>
        <button class={{ on: hub.enhanced }} disabled={locked || !!hub.busy} onclick={() => enhance.flip("enhanced")}>AI enhanced</button>
      </div>
      {#if enhance.step}
        <div class="note"><p>{enhance.step}</p><button class="btn sm" onclick={enhance.stop}>Stop here</button></div>
      {:else if hub.enhanced && enhance.report}
        <div class="note">
          <p>Made by trying changes on your build and keeping what measured better. Gear is left alone.</p>
          <Moves list={enhance.report.total} />
          <details>
            <summary>{enhance.report.reasons.length} {enhance.report.reasons.length === 1 ? "change" : "changes"} and why</summary>
            {#each enhance.report.reasons as r, i (i)}<div class="reason"><b>{r.what}</b><small>{r.why}</small><Moves list={r.moves} most={3} /></div>{:else}<p>Nothing tested better than what you have.</p>{/each}
          </details>
          {#if enhance.stale}<p class="warn">Your own version changed since.</p>{/if}
          <div class="actions">
            <button class="btn sm" onclick={() => enhance.make()}>Run again</button>
            <button class="btn sm ghost" onclick={() => hub.ask("Look at the open build and suggest the next improvements for its passives, gems and gear. Explain each one before you change anything.")}>Ask the assistant to go further</button>
          </div>
        </div>
      {/if}
    {/if}
  {/if}

  <section class="numbers">
    <div><small>Damage</small><b class="num">{big(hub.now.CombinedDPS)}</b></div>
    <div><small>Toughness</small><b class="num">{big(hub.now.TotalEHP)}</b></div>
    <div><small>Life</small><b class="num">{big(hub.now.Life)}</b></div>
  </section>
  <MainSkill />
  {#if total}<div class="line"><small>Against your character now</small><Moves list={total} none="the same" /></div>{/if}

  <section class="change" aria-live="polite">
    <div class="line">
      <small>{last ? last.what : "Change something and its effect shows here."}</small>
      {#if last}<Moves list={last.moves} />{/if}
    </div>
    <div class="actions">
      <button class="btn sm" disabled={!hub.history.undo || build.busy > 0 || locked} title={hub.history.undoLabel ?? undefined} onclick={() => hub.undo()}>Undo{hub.history.undo ? ` (${hub.history.undo})` : ""}</button>
      <button class="btn sm" disabled={!hub.history.redo || build.busy > 0 || locked} title={hub.history.redoLabel ?? undefined} onclick={() => hub.redo()}>Redo</button>
      {#if hub.changes.length > 1}<button class="btn sm ghost" onclick={() => (history = !history)}>{history ? "Hide changes" : "All changes"}</button>{/if}
    </div>
    {#if history}{#each hub.changes.slice(1) as c (c.id)}<div class="line past"><small>{c.what}</small><Moves list={c.moves} most={3} /></div>{/each}{/if}
  </section>

  <section class={{ off: locked }} inert={locked}>
    {#if build.view === "skills"}<MyGems />
    {:else if build.view === "items"}<MyGear />
    {:else}
      <h4>Best passives to take next</h4>
      {#if spare}<p class={["pts num", { over: spare.main < 0 }]}>{spare.main < 0 ? `${-spare.main} more ${spare.main === -1 ? "point" : "points"} than level ${build.info?.level} usually gives` : `${spare.main} ${spare.main === 1 ? "point" : "points"} to spend at level ${build.info?.level}`}{#if spare.ascendancy}, {spare.ascendancy} ascendancy points{/if}</p>{/if}
      <NextPicks />
      {#if build.view === "tree"}<p class="dim">Click any passive on the tree to take it, click it again to give it back.</p>{/if}
    {/if}
  </section>
</aside>

<style>
  .mine {
    flex: none;
    width: 336px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px;
    overflow-y: auto;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
    background: var(--bg-1);
  }
  header {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }
  .title {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  small {
    display: block;
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  p {
    margin: 0;
    font-size: var(--fs-sm);
    line-height: 1.4;
  }
  h4 {
    margin: 0;
    font-size: var(--fs-sm);
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .off {
    opacity: 0.5;
  }
  .note {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--r-1);
    background: var(--bg-3);
  }
  .actions,
  form {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  form {
    flex: 1;
    flex-wrap: nowrap;
  }
  form .input {
    flex: 1;
    min-width: 0;
  }
  .left {
    align-self: flex-start;
  }
  /* The column scrolls; without this a long one squashes what can hide its overflow. */
  .mine > :global(*) {
    flex-shrink: 0;
  }
  .flip {
    display: flex;
    overflow: hidden;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
  }
  .flip button {
    flex: 1;
    padding: 5px 10px;
    border: 0;
    background: transparent;
    color: var(--fg-2);
    font: inherit;
    font-size: var(--fs-sm);
    cursor: var(--cursor-pointer, pointer);
  }
  .flip button:hover {
    color: var(--fg-0);
  }
  .flip button.on {
    background: var(--bg-active);
    color: var(--fg-0);
  }
  .numbers {
    flex-direction: row;
    justify-content: space-between;
  }
  .numbers b {
    font-size: var(--fs-lg);
  }
  .change {
    padding: 10px 0;
    border-block: 1px solid var(--line-1);
  }
  .past {
    opacity: 0.8;
  }
  details {
    width: 100%;
    font-size: var(--fs-sm);
  }
  summary {
    cursor: var(--cursor-pointer, pointer);
  }
  .reason {
    padding: 6px 0;
    border-bottom: 1px solid var(--line-1);
  }
  .pts.over,
  .warn {
    color: var(--warn);
  }
</style>
