<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import MoreMenu from "$lib/components/MoreMenu.svelte";
  import { formatDate } from "$lib/i18n/format";
  import { revealItemInDir } from "@tauri-apps/plugin-opener";
  import { canDrop, itemDrag, startItemDrag } from "$lib/item-drag.svelte";
  import { build } from "$lib/state/build.svelte";
  import { game } from "$lib/state/game.svelte";
  import { ggg } from "$lib/state/ggg.svelte";
  import { ui } from "$lib/state/ui.svelte";
  import { loadTree } from "$lib/tree/load";
  import { hub, message, same } from "./hub.svelte";
  import { versions } from "./numbers.svelte";
  import SyncButton from "./SyncButton.svelte";
  import { enhance } from "./enhance.svelte";
  import type { Plan } from "./types";

  let picking = $state(false);
  /** A new version in a project (null: in none), or a new project when `project` is not set. */
  let naming = $state<{ from: "character" | "open" | "blank"; name: string; project?: string | null } | null>(null);
  let renamingProject = $state<string | null>(null);
  let folded = $state<Record<string, boolean>>({});
  let renaming = $state.raw<Plan | null>(null);
  let draft = $state("");
  let clock = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => !document.hidden && (clock = Date.now()), 60_000);
    return () => clearInterval(t);
  });

  // Here, as the rail is on every tab: the world lists have to be there wherever the user starts.
  $effect(() => {
    if (hub.state && hub.ascendancy !== hub.topFor) void hub.loadTop();
  });

  $effect(() => {
    const level = build.info?.level;
    if (hub.atMine && level && hub.level !== level) hub.followMine(level);
  });
  $effect(() => {
    const version = build.tree?.treeVersion;
    if (version && hub.model?.version !== version) void loadTree(version).then((t) => (hub.model = t.model), () => {});
  });

  // The gains under the AI versions and the numbers on the other tabs go by these.
  $effect(() => {
    void build.rev;
    void build.info?.generation;
    if (build.info) void versions.readPanel();
  });
  $effect(() => {
    if (!enhance.step && !hub.busy && hub.base && hub.ais.length) void versions.load([hub.base, ...hub.ais]);
  });

  const c = $derived(hub.character);
  const list = $derived(ggg.characters(game.current, "pc")?.rows ?? []);
  const account = $derived(ggg.account?.name ?? null);
  const fresh = $derived(list.filter((r) => !(hub.state?.characters ?? []).some((k) => k.name === r.name)).sort((a, b) => b.level - a.level));
  const ago = $derived.by(() => {
    if (!c) return "";
    const min = Math.max(0, Math.round((clock - c.syncedAt) / 60_000));
    return min < 60 ? new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(-min, "minute") : formatDate(c.syncedAt);
  });
  const focus = (el: HTMLInputElement) => {
    el.focus();
    el.select();
  };

  $effect(() => {
    if (picking && account) void ggg.listCharacters(game.current, "pc", 5 * 60_000).catch((e: unknown) => (hub.problems = [message(e)]));
  });

  async function signIn() {
    try {
      if (await ggg.signIn()) picking = true;
    } catch (e) {
      hub.problems = [message(e)];
    }
  }
  const loose = $derived(hub.versions(null));
  function start(project?: string | null) {
    const from = c ? "character" : "blank";
    if (project === undefined) naming = { from, name: "" };
    else naming = { from: hub.project === project && hub.plan ? "open" : from, project, name: hub.nextName(project ? "Version 1" : `${c?.name ?? "My"} build`, project) };
  }
  /** Drag a build onto another project to move it there. */
  function drag(e: PointerEvent, p: Plan) {
    startItemDrag(e, {
      itemId: -1,
      art: { name: p.name, baseName: null, rarity: null, label: p.name },
      from: `project:${p.project ?? ""}`,
      fits: ["project:", ...hub.projects.map((x) => `project:${x}`)],
      drop: (to) => void hub.movePlan(p, to.slice(8) || null),
    });
  }
  const hot = (project: string | null) => itemDrag.current?.over === `project:${project ?? ""}` && canDrop(itemDrag.current, itemDrag.current.over);
  async function create() {
    const n = naming;
    if (!n?.name.trim()) return;
    if (n.from === "blank" && !c) {
      naming = null;
      ui.newBuildOpen = true;
      return;
    }
    if (n.project === undefined ? await hub.newProject(n.name, n.from) : await hub.create(n.name.trim(), n.from, { project: n.project })) naming = null;
  }
  async function open(path: string) {
    if (same(path, hub.file)) return;
    if (await hub.settle()) await hub.load(path);
  }
  const folder = () => hub.work("Opening the folder", async () => revealItemInDir(await hub.call<string>("folder")));
</script>

{#snippet version(p: Plan)}
  {const on = $derived(same(p.path, hub.file))}
  {const ais = $derived(hub.aisOf(p))}
  <div class="row">
    {#if renaming === p}
      <input class="input" bind:value={draft} {@attach focus} onblur={() => { const p = renaming; renaming = null; if (p) void hub.renamePlan(p, draft); }} onkeydown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") renaming = null; }} />
    {:else}
      <button class={["build", { on, near: !on && same(p.path, hub.base?.path) }]} disabled={!!hub.busy} onpointerdown={(e) => drag(e, p)} onclick={() => open(p.path)}><b>{p.name}</b>{#if hub.planned === p}<small class="ok">In the game</small>{/if}{#if on && !hub.enhanced && build.info?.unsaved}<small>Not saved yet</small>{/if}</button>
      <MoreMenu align="end" label={`Options for ${p.name}`} items={[{ label: "Rename", onclick: () => { draft = p.name; renaming = p; } }, ...[null, ...hub.projects].filter((x) => x !== p.project).map((x) => ({ label: x ? `Move to ${x}` : "Take out of the project", onclick: () => void hub.movePlan(p, x) })), ...(/^Better at level \d/.test(p.name) && !ais.length ? hub.versions(p.project).filter((x) => x !== p).map((x) => ({ label: `Put under ${x.name} as an AI version`, onclick: () => void hub.putUnder(p, x) })) : []), { label: "Remove", danger: true, disabled: same(p.path, hub.base?.path), onclick: () => void hub.removePlan(p) }]} />
    {/if}
  </div>
  {#each ais as a (a.path)}
    {const open = $derived(same(a.path, hub.file))}
    {const gained = $derived(enhance.gained(a, p))}
    <div class="row ai">
      <button class={["build", { on: open }]} disabled={!!hub.busy || !!enhance.step} title={`Made by the app from ${p.name}`} onclick={() => enhance.show(a)}><b><Icon name="star" size={11} /> {hub.titleOf(a)}</b>{#if hub.planned === a}<small class="ok">In the game</small>{/if}{#if gained.length}<small>{gained.slice(0, 2).map((m) => `${m.text} ${m.label.toLowerCase()}`).join(", ")}</small>{/if}{#if open && build.info?.unsaved}<small>Not saved yet</small>{/if}</button>
      <MoreMenu align="end" label={`Options for ${hub.fullName(a)}`} items={[{ label: "Remove", danger: true, disabled: open, onclick: () => void hub.removePlan(a) }]} />
    </div>
  {/each}
{/snippet}

{#snippet form()}
  {#if naming}
    <form onsubmit={(e) => { e.preventDefault(); void create(); }}>
      {#if c}<input class="input" bind:value={naming.name} placeholder={naming.project === undefined ? "Name, such as Heavy bleed" : "Name"} aria-label="Name" {@attach focus} />{/if}
      <label><input type="radio" bind:group={naming.from} value="character" disabled={!c} /> From my character</label>
      <label><input type="radio" bind:group={naming.from} value="open" /> Copy of what is open</label>
      <label title="Your class and level, with nothing taken and nothing worn"><input type="radio" bind:group={naming.from} value="blank" /> From scratch</label>
      <div class="two"><button class="btn sm primary" disabled={!!hub.busy || (!!c && !naming.name.trim())}>{c ? "Create" : "Pick a class"}</button><button type="button" class="btn sm ghost" onclick={() => (naming = null)}>Cancel</button></div>
    </form>
  {/if}
{/snippet}

<aside class="rail">
  <section>
    <button class="who" aria-expanded={picking} onclick={() => (picking = !picking)}>
      <span class="face">{(c?.name ?? "?").slice(0, 1)}</span>
      <span class="id">
        <b>{c?.name ?? "Choose a character"}</b>
        <small>{c ? `${c.ascendancy ?? c.className ?? ""} · level ${c.level}` : (account ?? "Not signed in")}</small>
      </span>
      <Icon name={picking ? "caret-up" : "caret-down"} size={12} />
    </button>

    {#if picking}
      <div class="picker">
        {#each ggg.accounts as a (a.name)}
          <button class={["acct", { on: a.name === account }]} disabled={!!hub.busy} onclick={() => a.name !== account && void ggg.switchTo(a.name).catch((e: unknown) => (hub.problems = [message(e)]))}>
            <Icon name="user" size={13} /> <span>{a.name}</span>{#if a.name === account}<small>active</small>{/if}
          </button>
        {/each}
        <button class="acct add" disabled={ggg.signingIn} onclick={signIn}><Icon name="plus" size={13} /> {ggg.signingIn ? "Finish in your browser" : ggg.accounts.length ? "Add another account" : "Sign in with Path of Exile"}</button>
        {#if ggg.signingIn}<button class="btn sm ghost" onclick={() => ggg.cancel()}>Cancel sign-in</button>{/if}
        {#if hub.state?.characters.length}
          <h3>In the app</h3>
          {#each hub.state.characters as k (`${k.account}/${k.name}`)}
            <div class="row">
              <button class={["line", { on: k.name === c?.name }]} disabled={!!hub.busy} onclick={() => { picking = false; if (k.name !== c?.name) void hub.pick(k.name, k.account); }}><span>{k.name}</span><small>{k.ascendancy ?? k.className} · {k.level}</small></button>
              <MoreMenu align="end" label={`Options for ${k.name}`} items={[{ label: "Take off this list", onclick: () => void hub.forget(k.name, k.account) }]} />
            </div>
          {/each}
        {/if}
        {#if account}
          <h3>{fresh.length ? `More on ${account}` : ggg.listing ? "Looking up characters" : ""}</h3>
          <div class="more">
            {#each fresh as r (r.key)}<button class="line" disabled={!!hub.busy} onclick={() => { picking = false; void hub.sync(r.name).then(() => hub.openCharacter()); }}><span>{r.name}</span><small>{r.className} · {r.level}</small></button>{/each}
          </div>
        {/if}
      </div>
    {/if}
  </section>

  <section>
    {#if c}
      <button class={["build now", { on: hub.inGame }]} disabled={!!hub.busy} onclick={() => open(`${hub.builds}/My character/${hub.owner}.xml`)}>
        <span><b>In game now</b><small>{hub.busy?.startsWith("Getting") ? "Updating" : `Updated ${ago}`}</small></span>
      </button>
      <button class="sync" title="Update from the game" aria-label="Update from the game" disabled={!!hub.busy || !account} onclick={() => hub.sync(c.name)}><Icon name="arrows-clockwise" size={14} /></button>
    {/if}
  </section>

  <SyncButton />

  <section class="plans">
    {#each hub.projects as project (project)}
      {const list = $derived(hub.versions(project))}
      {const here = $derived(hub.project === project)}
      {const shut = $derived(folded[project] ?? !here)}
      <div class={["project", { here, hot: hot(project) }]} data-drop-slot={`project:${project}`}>
        <div class="row">
          {#if renamingProject === project}
            <input class="input" bind:value={draft} {@attach focus} onblur={() => { const p = renamingProject; renamingProject = null; if (p) void hub.renameProject(p, draft); }} onkeydown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") renamingProject = null; }} />
          {:else}
            <button class="line title" aria-expanded={!shut} onclick={() => (folded[project] = !shut)}><Icon name={shut ? "caret-right" : "caret-down"} size={11} /><b>{project}</b><small>{list.length}</small></button>
            <button class="btn sm ghost icon" title="New version in this project" aria-label={`New version in ${project}`} disabled={!!hub.busy} onclick={() => { folded[project] = false; start(project); }}><Icon name="plus" size={12} /></button>
            <MoreMenu align="end" label={`Options for ${project}`} items={[{ label: "Rename", onclick: () => { draft = project; renamingProject = project; } }, { label: "Remove", danger: true, disabled: here && !!hub.plan, onclick: () => void hub.removeProject(project) }]} />
          {/if}
        </div>
        {#if !shut}
          {#each list as p (p.path)}{@render version(p)}{:else}{#if naming?.project !== project}<p class="dim">Nothing in here yet.</p>{/if}{/each}
          {#if naming?.project === project}{@render form()}{/if}
        {/if}
      </div>
    {/each}

    {#if loose.length || naming?.project === null || !hub.projects.length}
      <div class={["project", { hot: hot(null) }]} data-drop-slot="project:">
        <h3>{hub.projects.length ? "In no project" : "My builds"}</h3>
        {#each loose as p (p.path)}{@render version(p)}{:else}<p class="dim">No builds yet. Start one from your character and change whatever you like.</p>{/each}
        {#if naming?.project === null}{@render form()}{/if}
      </div>
    {/if}

    {#if naming && naming.project === undefined}{@render form()}
    {:else}
      <button class="btn new" disabled={!!hub.busy || !c} title="A project holds the versions of one idea, such as a bleed build, and has its own watchlist" onclick={() => start()}><Icon name="plus" size={13} /> New project</button>
      {#if !hub.projects.length && !naming}<button class="btn sm ghost new" disabled={!!hub.busy} onclick={() => start(null)}>New build without a project</button>{/if}
    {/if}
  </section>

  <footer>
    {#if hub.busy}<p class="busy">{hub.busy}...</p>{/if}
    {#each hub.problems as p, i (i)}<p class="bad" role="alert">{p}</p>{/each}
    {#if hub.problems.length}<button class="btn sm ghost" onclick={() => (hub.problems = [])}>Clear</button>{/if}
    <button class="btn sm ghost" onclick={folder}><Icon name="folder" size={13} /> My files</button>
  </footer>
</aside>

<style>
  .rail {
    flex: none;
    width: 232px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 12px;
    overflow-y: auto;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
    background: var(--bg-1);
    font-size: var(--fs-sm);
  }
  section {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .plans {
    flex-direction: column;
    flex-wrap: nowrap;
  }
  button {
    font: inherit;
  }
  small {
    display: block;
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  h3 {
    margin: 4px 0 0;
    color: var(--fg-3);
    font-size: var(--fs-xs);
    font-weight: 600;
  }
  p {
    margin: 0;
    line-height: 1.4;
  }
  .who,
  .build,
  .line,
  .acct {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 8px;
    border: 1px solid transparent;
    border-radius: var(--r-1);
    background: transparent;
    color: var(--fg-1);
    text-align: left;
    cursor: var(--cursor-pointer, pointer);
  }
  .who {
    padding: 4px;
    color: var(--fg-0);
  }
  .who:hover,
  .build:hover,
  .line:hover,
  .acct:hover {
    background: var(--bg-hover);
  }
  .face {
    display: grid;
    flex: none;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 2px solid var(--focus);
    border-radius: 50%;
    background: var(--bg-3);
    font-size: var(--fs-lg);
    font-weight: 700;
  }
  .id {
    flex: 1;
    min-width: 0;
  }
  .picker {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    padding: 8px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-1);
    background: var(--bg-2);
  }
  .acct,
  .line {
    padding: 5px 6px;
  }
  .acct.add {
    color: var(--focus);
  }
  .line {
    justify-content: space-between;
  }
  .on.line,
  .on.acct {
    color: var(--fg-0);
    font-weight: 600;
  }
  .more {
    max-height: 200px;
    overflow-y: auto;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .row > .build,
  .row > .line {
    flex: 1;
    min-width: 0;
  }
  .build {
    display: block;
    border-color: var(--line-1);
    overflow-wrap: anywhere;
  }
  .build b {
    font-weight: 500;
  }
  .build.on {
    border-color: var(--focus);
    background: var(--bg-3);
    color: var(--fg-0);
  }
  .build.near {
    border-color: var(--line-2);
  }
  /* AI versions hang under the version they came from. */
  .row.ai {
    position: relative;
    padding-left: 20px;
  }
  .row.ai::before {
    content: "";
    position: absolute;
    top: -4px;
    bottom: 50%;
    left: 9px;
    width: 8px;
    border: solid var(--line-2);
    border-width: 0 0 1px 1px;
    border-bottom-left-radius: 6px;
  }
  .row.ai + .row.ai::before {
    top: calc(-50% - 4px);
  }
  .project {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 4px;
    border: 1px solid transparent;
    border-radius: var(--r-1);
  }
  .project.here {
    border-color: var(--line-1);
    background: var(--bg-2);
  }
  .project.hot {
    border-color: var(--focus);
  }
  .title {
    justify-content: flex-start;
    overflow-wrap: anywhere;
  }
  .title small {
    margin-left: auto;
  }
  .ok {
    color: var(--ok);
  }
  .now {
    flex: 1;
    width: auto;
  }
  .sync {
    width: 36px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-1);
    background: transparent;
    color: var(--fg-1);
    cursor: var(--cursor-pointer, pointer);
  }
  .new {
    justify-content: center;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-1);
  }
  .two {
    display: flex;
    gap: 6px;
  }
  footer {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: auto;
  }
  .bad {
    color: var(--bad);
    overflow-wrap: anywhere;
  }
  .busy {
    color: var(--focus);
  }
</style>
