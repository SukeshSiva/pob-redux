<script lang="ts">
  import { listen } from "@tauri-apps/api/event";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { onMount } from "svelte";
  import { isMaxrollGuideLink, isMobalyticsLink } from "$lib/engine.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { hub } from "./hub.svelte";
  import { sites, siteUrl } from "./sites.svelte";

  let hole = $state<HTMLDivElement | null>(null);
  let note = $state<string | null>(null);
  const site = $derived(sites.open);
  const build = $derived(isMobalyticsLink(sites.page) || isMaxrollGuideLink(sites.page) || /^https:\/\/(?:pobb\.in\/[\w-]{6,}|poe\.ninja\/poe2\/pob\/\w+)/.test(sites.page));

  const area = () => {
    const r = hole!.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };
  // The site is drawn by the window, above every part of this page, so it steps aside for menus and dialogs.
  const covered = () => !!document.querySelector('[role="menu"], [role="dialog"], [role="alertdialog"], dialog[open]');

  $effect(() => {
    if (!hole || !site) return;
    note = null;
    let hidden = covered();
    if (!hidden) void sites.place(area());
    const size = new ResizeObserver(() => hidden || sites.area(area()));
    size.observe(hole);
    const over = new MutationObserver(() => {
      const now = covered();
      if (now === hidden) return;
      hidden = now;
      if (hidden) sites.cover();
      else void sites.place(area());
    });
    over.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["role", "open"] });
    return () => {
      size.disconnect();
      over.disconnect();
    };
  });
  onMount(() => {
    const off = [
      listen<{ url: string; loading: boolean }>("site:page", (e) => {
        sites.page = e.payload.url;
        sites.loading = e.payload.loading;
      }),
      listen("site:download", () => (note = "Files are not saved from here. Use Open in browser for that.")),
    ];
    return () => {
      for (const o of off) void o.then((f) => f());
      sites.cover();
    };
  });

  async function take() {
    const failed = await hub.addText(await sites.url());
    note = failed ? failed.join(" ") : "Added to your watchlist.";
  }
</script>

<div class="pane">
  <div class="bar">
    <button class="btn sm ghost" onclick={sites.leave}><Icon name="caret-left" size={12} /> Back to my build</button>
    <button class="btn sm ghost icon" title="Back" aria-label="Back" onclick={() => sites.go("back")}>&larr;</button>
    <button class="btn sm ghost icon" title="Forward" aria-label="Forward" onclick={() => sites.go("forward")}>&rarr;</button>
    <button class="btn sm ghost icon" title="Reload" aria-label="Reload" onclick={() => sites.go("reload")}><Icon name="arrows-clockwise" size={12} /></button>
    <span class="url" title={sites.page}>{sites.loading ? "Loading " : ""}{sites.page}</span>
    {#if note}<span class="dim" role="status">{note}</span>{/if}
    {#if build}<button class="btn sm primary" disabled={!!hub.busy} onclick={take}>{hub.busy ? `${hub.busy}...` : "Add this build to my watchlist"}</button>{/if}
    {#if siteUrl(sites.page) && !sites.has(sites.page)}<button class="btn sm" onclick={async () => sites.add(await sites.url())}>Bookmark this page</button>{/if}
    <button class="btn sm ghost" onclick={async () => openUrl(await sites.url())}>Open in browser</button>
    <button class="btn sm ghost icon" title="Close the site" aria-label="Close the site" onclick={() => sites.close()}><Icon name="x" size={12} /></button>
  </div>
  <div class="hole" bind:this={hole}>{#if sites.error}<p class="bad" role="alert">{sites.error}</p>{:else}<p class="dim">{sites.loading ? "Loading..." : ""}</p>{/if}</div>
</div>

<style>
  .pane {
    position: absolute;
    z-index: 30;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg-0);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border-bottom: 1px solid var(--line-1);
    font-size: var(--fs-sm);
  }
  .url {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--fg-3);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hole {
    flex: 1;
    display: grid;
    min-height: 0;
    place-items: center;
  }
  .dim {
    color: var(--fg-3);
  }
  .bad {
    color: var(--bad);
  }
</style>
