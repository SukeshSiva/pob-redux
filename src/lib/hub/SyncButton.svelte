<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { formatDateTime } from "$lib/i18n/format";
  import { build } from "$lib/state/build.svelte";
  import { enhance } from "./enhance.svelte";
  import { hub } from "./hub.svelte";

  /** Puts whichever version is open into the game's own Build Planner. On every tab, so it never has to be looked for. */
  const name = $derived(hub.plan ? hub.fullName(hub.plan) : "");
  const off = $derived(!hub.owner ? "Choose a character first." : hub.inGame ? "Your character itself is open. Open or start a build to sync it." : !hub.plan ? "Save this as one of your builds to sync it." : "");
  const at = $derived(hub.sentAt && formatDateTime(hub.sentAt, { timeStyle: "short" }));
  const other = $derived(hub.planned && !hub.inPlanner ? hub.planned : null);
</script>

{#if build.loaded}
  <button class={["sync", { done: hub.inPlanner && !off }]} disabled={!!off || !!hub.busy || !!enhance.step} title="Your character has one file in the game's Build Planner. It gets the whole build, with the level each part is for." onclick={() => hub.sendToGame()}>
    <Icon name={hub.inPlanner && !off ? "check" : "paper-plane"} size={18} />
    <span><b>{off ? "Sync to the game" : hub.inPlanner ? "Synced to the game" : `Sync ${name} to the game`}</b>
      <small>{off || (hub.inPlanner ? `${name}${at ? `, ${at}` : ""}. Changes follow by themselves. Click to sync again.` : other ? `Takes the place of ${other.project ? `${other.project}, ` : ""}${hub.fullName(other)}` : "Shows up in the game's Build Planner")}</small></span>
  </button>
{/if}

<style>
  .sync {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 10px 12px;
    border: 1px solid var(--focus);
    border-radius: var(--r-2);
    background: var(--focus);
    color: var(--bg-0);
    font: inherit;
    text-align: left;
    cursor: var(--cursor-pointer, pointer);
  }
  .sync:hover:not(:disabled) {
    filter: brightness(1.1);
  }
  .sync > :global(svg) {
    flex: none;
  }
  span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  b,
  small {
    display: block;
    line-height: 1.3;
  }
  small {
    margin-top: 2px;
    color: inherit;
    font-size: var(--fs-xs);
  }
  .done {
    border-color: var(--ok);
    background: transparent;
    color: var(--ok);
  }
  .sync:disabled {
    border-color: var(--line-2);
    background: var(--bg-2);
    color: var(--fg-2);
    cursor: default;
  }
</style>
