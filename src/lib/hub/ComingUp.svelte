<script lang="ts">
  import { build } from "$lib/state/build.svelte";
  import GemChip from "./GemChip.svelte";
  import { hub } from "./hub.svelte";
  import { AHEAD, coming } from "./progress";

  const level = $derived(build.info?.level ?? 1);
  const ahead = $derived(hub.atLevel(level + AHEAD));
  const gems = $derived(coming(ahead.skills, hub.facts, hub.myGems, level));
</script>

{#if gems.length}
  <h3>Opens by level {level + AHEAD}</h3>
  <ul>
    {#each gems as g (g.name)}
      <li>
        <GemChip name={g.name} share={{ n: g.by.length, of: ahead.builds.length }} />
        <small>Opens at level {g.level}{g.uncut ? `: keep an ${g.uncut} for it` : ""}. {g.by.length === 1 ? "One build has" : `${g.by.length} builds have`} it {g.for ? `in ${g.for}` : "running"} by then, and you don't.</small>
      </li>
    {/each}
  </ul>
{/if}

<style>
  h3 {
    margin: 6px 0 0;
    font-size: var(--fs-sm);
  }
  ul {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 12px;
    min-width: 0;
  }
  small {
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
</style>
