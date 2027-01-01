<script lang="ts">
  import { readText } from "@tauri-apps/plugin-clipboard-manager";
  import { open as openDialog } from "@tauri-apps/plugin-dialog";
  import Icon from "$lib/components/Icon.svelte";
  import { formatDate, formatNumber } from "$lib/i18n/format";
  import { build } from "$lib/state/build.svelte";
  import GemChip from "./GemChip.svelte";
  import { hub } from "./hub.svelte";
  import { world } from "./world.svelte";
  import { writeText } from "@tauri-apps/plugin-clipboard-manager";
  import DiffList from "./DiffList.svelte";
  import { journal } from "./journal.svelte";
  import { shareLink } from "./share";
  import type { Reference } from "./types";

  let link = $state("");
  let renaming = $state<number | null>(null);
  let draft = $state("");

  const linked = (r: Reference) => /^(https?:\/\/|community:)/.test(r.source);
  const stat = (r: Reference, key: string) => r.stats.find((s) => s.stat === key)?.value ?? 0;
  const amount = (r: Reference, key: string) => (stat(r, key) ? formatNumber(stat(r, key), { notation: "compact", maximumFractionDigits: 1 }) : "0");
  const from = (r: Reference) => {
    if (r.source.startsWith("community:")) return "PoB Redux community";
    try {
      return new URL(r.source).hostname.replace(/^www\./, "");
    } catch {
      return "A file or code";
    }
  };

  async function add() {
    const raw = link.trim() || (await readText().catch(() => ""));
    const failed = await hub.addText(raw);
    if (failed) link = failed.join("\n");
  }
  async function share() {
    const ticked = hub.refs.filter((r) => r.on);
    const { url, count, left } = shareLink(ticked.length ? ticked : hub.refs);
    if (!count) return build.say("None of these builds came from a link, so there is nothing to share.");
    await writeText(url);
    build.say(`Copied a link with ${count === 1 ? "1 build" : `${count} builds`}.${left ? ` ${left} came from a file or code and can't go in a link.` : ""} Whoever pastes it in the box here gets the same list.`);
  }
  async function files() {
    const picked = await openDialog({ multiple: true, filters: [{ name: "Build files", extensions: ["xml", "build"] }] });
    if (picked) await hub.addFiles([picked].flat());
  }
  function commit(r: Reference) {
    if (renaming !== r.id) return;
    renaming = null;
    void hub.rename(r, draft);
  }
</script>

{#snippet card(r: Reference)}
      <article class={{ on: r.on }}>
        <input type="checkbox" checked={r.on} aria-label={`Compare with ${r.label}`} onchange={() => hub.toggle(r.id)} />
        <div class="id">
          {#if renaming === r.id}
            <input class="input" bind:value={draft} {@attach (el: HTMLInputElement) => { el.focus(); el.select(); }} onblur={() => commit(r)} onkeydown={(e) => { if (e.key === "Enter") commit(r); if (e.key === "Escape") renaming = null; }} />
          {:else}<button class="name" title="Rename" onclick={() => { draft = r.label; renaming = r.id; }}>{r.label} <Icon name="pencil" size={11} /></button>{/if}
          <small>{r.ascendancy ?? r.className}, level {r.level}, {from(r)}, read {formatDate(r.modified)}{#if r.stages.length > 1}, {r.stages.length} parts{/if}{#if build.tree && r.treeVersion !== build.tree.treeVersion}, <span class="warn">older tree</span>{/if}</small>
        </div>
        <span class="skillcell">{#if r.mainSkill}<GemChip name={r.mainSkill} />{/if}</span>
        <span class="stars" role="group" aria-label={`Rating of ${r.label}`}>{#each [1, 2, 3, 4, 5] as n (n)}<button class={{ lit: r.rank >= n }} title={n === 1 ? "Counts as one build" : `Counts like ${n} builds`} aria-label={`Rate ${n}`} aria-pressed={r.rank === n} onclick={() => hub.rate(r.id, n)}><Icon name="star-fill" size={13} /></button>{/each}</span>
        <span class="nums num" title={r.mainSkill ? `Damage of ${r.mainSkill} by Path of Building, with the settings the author saved. Authors assume different bosses and buffs, so read it as a rough size.` : undefined}><span>{amount(r, "CombinedDPS")} <small>damage</small></span><span>{amount(r, "TotalEHP")} <small>toughness</small></span></span>
        <span class="acts">
          <button class="btn sm ghost icon" title={linked(r) ? "Get the author's latest version" : "Added from a file or code, so there is nothing to refresh"} aria-label={`Refresh ${r.label}`} disabled={!!hub.busy || !linked(r)} onclick={() => hub.refresh([r])}><Icon name="arrows-clockwise" size={13} /></button>
          <button class="btn sm ghost icon" title="Start my own build from this one" aria-label={`Start my own build from ${r.label}`} disabled={!!hub.busy} onclick={() => hub.create(hub.nextName(r.label), "reference", { id: r.id })}><Icon name="copy" size={13} /></button>
          <button class="btn sm ghost icon" title="Remove. The file moves to Watchlist\Removed." aria-label={`Remove ${r.label}`} disabled={!!hub.busy} onclick={() => hub.remove(r)}><Icon name="x" size={13} /></button>
        </span>
        {#if journal.guides[r.source]}
          {const news = $derived(journal.guides[r.source]!)}
          <details class="news"><summary>Changed by its author, seen {formatDate(news.at)}</summary><DiffList diff={news.diff} most={8} /><button class="btn sm ghost" onclick={() => journal.forget(r.source)}>Got it</button></details>
        {/if}
      </article>
{/snippet}

<div class="page hubpage">
  <section class="own">
    <h2>Yours</h2>
    <p class="dim">Builds you added yourself. Whatever is ticked here or below shows up on the Tree, Skills and Items tabs.</p>
    {#if hub.refs.length > 1}<p class="dim"><b>What the stars do:</b> a build with 3 stars counts like 3 builds. That decides the colours on the tree, the order of skills, supports and gear, what the "Taken by at least" slider keeps, and it nudges the passives suggested next. Counts such as "3 of 4" always count each build once. "My stars count" above the tree switches it off without losing your stars.</p>{/if}
    <form onsubmit={(e) => { e.preventDefault(); void add(); }}>
      <input class="input" bind:value={link} disabled={!!hub.busy} placeholder="Paste a Mobalytics, Maxroll, pobb.in, poe.ninja PoB or shared watchlist link, or a build code" />
      <button class="btn primary" disabled={!!hub.busy}>{link.trim() ? "Add" : "Paste and add"}</button>
      <button type="button" class="btn" disabled={!!hub.busy} onclick={files}>Choose files</button>
      <button type="button" class="btn" disabled={!!hub.busy || !hub.refs.some(linked)} onclick={() => hub.refresh(hub.refs)}><Icon name="arrows-clockwise" size={13} /> Refresh all</button>
      <button type="button" class="btn" disabled={!hub.refs.some(linked)} title="Copies one link with the ticked builds, their names and your stars. With none ticked, all of them." onclick={share}><Icon name="copy" size={13} /> Share as a link</button>
    </form>
    {#if hub.busy}<p class="busy">{hub.busy}...</p>{/if}
    {#each hub.problems as p, i (i)}<p class="bad" role="alert">{p}</p>{/each}

    <div class="list">
      {#each hub.yours as r (r.id)}{@render card(r)}{:else}<p class="dim">Nothing here yet. Paste a link above.</p>{/each}
    </div>
  </section>

  <section class="own app">
    <h2>From the app: how the world plays {hub.ascendancy ?? "your class"}</h2>
    <p class="dim">One list per way of playing, made from the public guides and shared builds for it. Tick one to put it next to yours. Lists refresh themselves after a week.</p>
    <div class="cards">
      {#each world.styles as s (s.key)}
        {const got = $derived(world.guides(s))}
        {const failed = $derived(s.guides.filter((g) => world.failed[g.id]))}
        <article class={["pick", { on: world.isOn(s.key) }]}>
          <label class="tick"><input type="checkbox" checked={world.isOn(s.key)} onchange={() => hub.toggleWorld(s.key)} /> <b>{s.name}</b></label>
          {#if s.guides[0]?.mainSkill}<GemChip name={s.guides[0].mainSkill} />{/if}
          <small>{s.guides.length === 1 ? "1 guide" : `Average of ${s.guides.length} guides`}: {s.guides.map((g) => g.author).join(", ")}</small>
          <small class="end">
            {#if world.busy === s.key}<span class="busy">Reading {got.length + 1} of {s.guides.length}...</span>
            {:else if got.length}Read {formatDate(world.age(s))} <button class="btn sm ghost icon" title="Read these guides again" aria-label={`Refresh ${s.name}`} disabled={!!world.busy} onclick={() => hub.refreshWorld(s.key)}><Icon name="arrows-clockwise" size={12} /></button>
            {:else}Read when you tick it{/if}
            {#if failed.length}<span class="warn" title={failed.map((g) => world.failed[g.id]).join("\n")}>{failed.map((g) => g.author).join(", ")} couldn't be read</span>{/if}
          </small>
          {#if world.moved[s.key]}
            {const m = $derived(world.moved[s.key]!)}
            <div class="trend"><small>Since {formatDate(m.since)}</small>{#each m.trends.slice(0, 5) as t (t.name)}<span class={t.to > t.from ? "up" : "down"}>{t.to > t.from ? "+" : "−"} {t.name} <small>{Math.round(t.from * 100)}% to {Math.round(t.to * 100)}%</small></span>{:else}<span class="dim">Nothing moved</span>{/each}</div>
          {/if}
        </article>
      {:else}<p class="dim">{hub.top === null ? "Looking for builds" : "No public builds for this class yet."}</p>{/each}
    </div>
  </section>

  <section class="own picks">
    <h2>{hub.pickTitle}</h2>
    {#if hub.picked.length}
      <h3>The ones you watch</h3>
      <div class="list">{#each hub.picked as r (r.id)}{@render card(r)}{/each}</div>
      <h3>More to pick from</h3>
    {/if}
    <p class="dim">Single builds to add one by one: written guides and the most liked shared builds, mixed so you don't get the same skill or author over and over.</p>
    <div class="cards">
      {#each hub.top ?? [] as c (c.id)}
        <article class="pick">
          <b>{c.title}</b>
          <small>{c.author}, {c.site}</small>
          {#if c.mainSkill}<GemChip name={c.mainSkill} />{/if}
          <small>{c.why}</small>
          {#if hub.has(c)}<span class="ok">On your watchlist</span>{:else}<button class="btn sm" disabled={!!hub.busy} onclick={() => hub.addTop(c)}><Icon name="plus" size={11} /> Watch</button>{/if}
        </article>
      {:else}<p class="dim">{hub.top === null ? "Looking for builds" : "No picks for this class yet. Paste a guide link above."}</p>{/each}
    </div>
  </section>
</div>

<style>
  .news {
    flex: 1 1 100%;
    grid-column: 1 / -1;
  }
  .news summary {
    color: var(--focus);
    cursor: var(--cursor-pointer, pointer);
  }
  .trend {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .up {
    color: var(--ok);
  }
  .down {
    color: var(--bad);
  }
  .own {
    padding-left: 14px;
    border-left: 3px solid var(--focus);
  }
  .own.app {
    border-color: var(--from-app);
  }
  .own.picks,
  .own.picks .on {
    border-color: var(--from-picks);
  }
  .own.app .on {
    border-color: var(--from-app);
  }
  h3 {
    margin: 22px 0 4px;
    font-size: var(--fs-md);
  }
  .tick {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .end {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 8px;
  }
  .page {
    flex: 1;
    min-height: 0;
    padding: 16px;
    overflow-y: auto;
    font-size: var(--fs-sm);
  }
  section + section {
    margin-top: 28px;
  }
  h2 {
    margin: 0;
    font-size: var(--fs-lg);
  }
  p {
    margin: 4px 0 12px;
    line-height: 1.5;
  }
  small {
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  form {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }
  form .input {
    flex: 1;
    min-width: 260px;
  }
  .list {
    container-type: inline-size;
  }
  .list article {
    display: grid;
    grid-template-columns: 20px minmax(0, 1fr) 170px 100px 190px 96px;
    align-items: center;
    gap: 6px 14px;
    margin-bottom: 6px;
    padding: 10px 12px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-1);
    background: var(--bg-1);
  }
  .list article.on {
    border-color: var(--focus);
  }
  @container (max-width: 820px) {
    .list article {
      grid-template-columns: 20px minmax(0, 1fr) 100px 190px;
    }
    .id {
      grid-column: 2 / 4;
    }
    .acts {
      grid-column: 4;
      grid-row: 1;
      justify-self: end;
    }
    .skillcell {
      grid-column: 2;
      grid-row: 2;
    }
    .list .stars {
      grid-column: 3;
      grid-row: 2;
    }
    .list .nums {
      grid-column: 4;
      grid-row: 2;
    }
  }
  .id {
    min-width: 0;
  }
  .id small {
    display: block;
  }
  .name {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--fg-0);
    font: inherit;
    font-weight: 600;
    text-align: left;
    cursor: var(--cursor-pointer, pointer);
  }
  .nums {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .stars {
    display: flex;
  }
  .stars button {
    padding: 2px;
    border: 0;
    background: transparent;
    color: var(--line-2);
    cursor: var(--cursor-pointer, pointer);
  }
  .stars button.lit {
    color: var(--c-unique);
  }
  .skillcell {
    min-width: 0;
  }
  .acts {
    display: flex;
    justify-content: flex-end;
    gap: 2px;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
    gap: 8px;
  }
  .pick {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
    padding: 12px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-1);
    background: var(--bg-1);
  }
  .pick > :last-child {
    margin-top: auto;
  }
  .ok {
    color: var(--ok);
  }
  .bad {
    color: var(--bad);
    overflow-wrap: anywhere;
  }
  .warn {
    color: var(--warn);
  }
  .busy {
    color: var(--focus);
  }
</style>
