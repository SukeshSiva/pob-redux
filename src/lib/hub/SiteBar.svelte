<script lang="ts">
  import ContextMenu from "$lib/components/ContextMenu.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { sites, siteUrl, type Site } from "./sites.svelte";

  let menu = $state<{ x: number; y: number; site: Site } | null>(null);
  let renaming = $state.raw<Site | null>(null);
  let url = $state("");
  let name = $state("");
  const good = $derived(siteUrl(url));
  const focus = (el: HTMLInputElement) => el.focus();

  function save(e: SubmitEvent) {
    e.preventDefault();
    if (renaming) sites.rename(renaming, name);
    else if (good) sites.add(good, name);
    else return;
    done();
  }
  function done() {
    sites.adding = false;
    renaming = null;
    url = name = "";
  }
  // The menu is gone by the time an option runs, so the options hold on to their site.
  const options = (site: Site) => [
    { label: "Rename", onclick: () => { renaming = site; name = site.name; } },
    { label: "Remove", danger: true, onclick: () => sites.remove(site) },
  ];
</script>

<div class="sites" role="group" aria-label="Websites">
  {#each sites.list as s (s.url)}
    <button class={["site", { on: sites.open?.url === s.url }]} aria-pressed={sites.open?.url === s.url} title={`${s.url}\nRight-click to rename or remove`} onclick={() => (sites.open?.url === s.url ? sites.leave() : sites.show(s))} oncontextmenu={(e) => { e.preventDefault(); menu = { x: e.clientX, y: e.clientY, site: s }; }}>{s.name}</button>
  {/each}
  <button class="site add" title="Add a website" aria-label="Add a website" aria-expanded={sites.adding} onclick={() => (sites.adding ? done() : (sites.adding = true))}><Icon name="plus" size={12} /></button>
  {#if sites.adding || renaming}
    <div class="pop" role="dialog" tabindex="-1" aria-label={renaming ? "Rename website" : "Add a website"} onkeydown={(e) => e.key === "Escape" && done()}><form onsubmit={save}>
      {#if !renaming}<input class="input" placeholder="Paste a link, such as your poe.ninja page" bind:value={url} {@attach focus} />{/if}
      <input class="input" placeholder="Name (optional)" bind:value={name} />
      {#if url.trim() && !good}<small class="bad">That is not a website link.</small>{/if}
      <div><button type="button" class="btn sm ghost" onclick={done}>Cancel</button><button class="btn sm primary" disabled={!renaming && !good}>{renaming ? "Rename" : "Add"}</button></div>
    </form></div>
  {/if}
</div>
{#if menu}
  <ContextMenu label={menu.site.name} x={menu.x} y={menu.y} items={options(menu.site)} onclose={() => (menu = null)} />
{/if}

<style>
  .sites {
    position: relative;
    display: flex;
    align-items: center;
    gap: 2px;
    margin-left: 6px;
    padding-left: 8px;
    border-left: 1px solid var(--line-1);
  }
  .site {
    max-width: 130px;
    padding: 5px 10px;
    overflow: hidden;
    border: 0;
    border-radius: var(--r-2);
    background: transparent;
    color: var(--fg-2);
    font: inherit;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: var(--cursor-pointer, pointer);
  }
  .site:hover {
    background: var(--bg-hover);
    color: var(--fg-0);
  }
  .site.on {
    background: var(--bg-active);
    color: var(--fg-0);
  }
  .add {
    display: grid;
    flex: none;
    place-items: center;
    padding: 7px;
  }
  .pop form {
    display: grid;
    gap: 8px;
  }
  .pop {
    position: absolute;
    z-index: 60;
    top: calc(100% + 8px);
    right: 0;
    width: 320px;
    padding: 12px;
    border: 1px solid var(--line-2);
    border-radius: var(--r-2);
    background: var(--bg-2);
    box-shadow: 0 10px 30px rgb(0 0 0 / 50%);
  }
  .pop form div {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
  }
  .bad {
    color: var(--bad);
  }
</style>
