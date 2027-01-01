<script lang="ts">
  import { untrack } from "svelte";
  import { engine } from "$lib/engine.svelte";
  import { build } from "$lib/state/build.svelte";
  import { goTo } from "$lib/state/tabs.svelte";

  /** Notes kept inside the open build's own file, so each version has its own. */
  let text = $state("");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting = false;
  const save = () => {
    clearTimeout(timer);
    if (!waiting) return;
    waiting = false;
    void build.run(() => engine.setNotes(text), { sync: false });
  };
  $effect(() => {
    void build.info?.generation;
    let live = true;
    untrack(() => {
      waiting = false;
      clearTimeout(timer);
      void engine.getNotes().then((r) => live && !waiting && (text = r.text), () => {});
    });
    return () => (live = false);
  });
  $effect(() => () => save());
</script>

<textarea class="input" rows="3" aria-label="Notes for this build" placeholder="Notes for this build: what to buy, what to try, what to ask" bind:value={text} oninput={() => { waiting = true; clearTimeout(timer); timer = setTimeout(save, 600); }} onblur={save}></textarea>
{#if text.length > 200 || /\^[x\d]|\n#/.test(text)}<button class="btn sm ghost" onclick={() => { save(); goTo("notes"); }}>Open the big editor</button>{/if}

<style>
  textarea {
    width: 100%;
    min-height: 64px;
    height: auto;
    padding: 8px;
    font: inherit;
    font-size: var(--fs-sm);
    line-height: 1.5;
    resize: vertical;
  }
  .btn {
    align-self: flex-start;
  }
</style>
