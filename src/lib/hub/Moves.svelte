<script lang="ts">
  import type { Move } from "./hub.svelte";
  let { list, most = 5, none = "no change in numbers" }: { list: Move[]; most?: number; none?: string } = $props();
</script>

<span class="moves num">
  {#each list.slice(0, most) as m (m.label)}<span class={m.good ? "up" : "down"}>{m.text} <small>{m.label}</small></span>{:else}<small class="dim">{none}</small>{/each}
</span>

<style>
  .moves {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 2px 10px;
    font-size: var(--fs-sm);
  }
  .up {
    color: var(--ok);
  }
  .down {
    color: var(--bad);
  }
  small {
    font-size: var(--fs-xs);
    opacity: 0.8;
  }
</style>
