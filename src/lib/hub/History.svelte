<script lang="ts">
  import { formatDateTime } from "$lib/i18n/format";
  import DiffList from "./DiffList.svelte";
  import { moves, type Numbers } from "./hub.svelte";
  import { journal } from "./journal.svelte";
  import Moves from "./Moves.svelte";
  import type { StatValue } from "./types";

  let most = $state(2);
  const numbers = (stats: StatValue[]) => Object.fromEntries(stats.map((s) => [s.stat, s.value])) as Numbers;
  /** Older readings lack numbers newer ones have, which is not a change. */
  const moved = ([a, b]: [StatValue[], StatValue[]]) => {
    const [x, y] = [numbers(a), numbers(b)];
    const both = (n: Numbers) => Object.fromEntries(Object.entries(n).filter(([k]) => k in x && k in y));
    return moves(both(x), both(y));
  };
</script>

{#each journal.entries.slice(0, most) as e (e.at)}
  <div class="entry">
    <small>{formatDateTime(e.at, { dateStyle: "medium", timeStyle: "short" })}</small>
    <Moves list={moved(e.stats)} most={4} none="" />
    <DiffList diff={e.diff} most={4} />
  </div>
{:else}<p class="dim">Nothing yet. Each time the app reads your character and something is different, it is noted here.</p>{/each}
{#if journal.entries.length > most}<button class="btn sm ghost" onclick={() => (most += 5)}>Earlier changes</button>{/if}

<style>
  .entry {
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line-0);
  }
  small {
    display: block;
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  p {
    margin: 0;
  }
</style>
