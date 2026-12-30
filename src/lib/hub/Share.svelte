<script lang="ts">
  import { weather } from "$lib/tree/scene";

  /** "3 of 4" in the colour the tree gives it, so a count reads the same on every screen. */
  let { n, of, heat, bar = false, unit = "", title }: { n: number; of: number; heat?: number; bar?: boolean; unit?: string; title?: string } = $props();
  const color = $derived(`rgb(${weather(heat ?? (of > 1 ? (n - 1) / (of - 1) : 1))})`);
</script>

<span class="share" {title} style:--c={color}>
  {#if bar}<span class="bar"><i style:width="{(n / Math.max(1, of)) * 100}%"></i></span>{:else}<i class="dot"></i>{/if}
  <span class="num">{n} of {of}{unit && ` ${unit}`}</span>
</span>

<style>
  .share {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
  .bar {
    width: 80px;
    height: 6px;
    overflow: hidden;
    border-radius: 3px;
    background: var(--bg-3);
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--c);
  }
  .dot {
    width: 7px;
    height: 7px;
    flex: none;
    border-radius: 50%;
    background: var(--c);
  }
</style>
