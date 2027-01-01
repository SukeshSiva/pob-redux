<script lang="ts">
  import type { Snippet } from "svelte";
  import { build } from "$lib/state/build.svelte";
  import { gameLocale } from "$lib/state/game-locale.svelte";
  import { hub } from "./hub.svelte";
  import Share from "./Share.svelte";
  import { gemArt, tip } from "./tip.svelte";

  type Props = {
    name: string;
    /** The gem's own hover card, when it sits in the open build. */
    hover?: (e: MouseEvent | FocusEvent) => void;
    group?: number;
    size?: "sm" | "md";
    dim?: boolean;
    have?: boolean;
    share?: { n: number; of: number; heat?: number; title?: string };
    children?: Snippet;
  };
  let { name, hover, group, size = "sm", dim = false, have = false, share, children }: Props = $props();

  const fact = $derived(hub.facts[name]);
  const level = $derived(build.info?.level ?? 1);
  const locked = $derived(!!fact && fact.level > level);
  const short = $derived(!fact ? "" : fact.kind === "lineage" ? "Lineage" : fact.tier > 0 ? `Lv ${fact.tier}` : "");
  const kind = $derived(fact?.kind === "spirit" ? "spirit" : fact?.kind === "skill" ? "skill" : "support");
  $effect(() => {
    if (fact) gemArt.want([name]);
  });
  const show = (e: MouseEvent | FocusEvent) => (hover ? hover(e) : tip.gem(e, name, group));
</script>

<span class={["gem", size, kind, { dim, have }]} role="note" onmouseenter={show} onmouseleave={tip.hide}>
  {#if gemArt.urls[name]}<img src={gemArt.urls[name]} alt="" />{:else}<i></i>{/if}
  <span class="n">{gameLocale.gem(name)}</span>
  {#if short}<span class={["lv", { locked }]}>{short}</span>{/if}
  {#if share}<span class="note"><Share n={share.n} of={share.of} heat={share.heat} title={share.title} /></span>{/if}
  {@render children?.()}
</span>

<style>
  .gem {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
    color: var(--fg-1);
    font-size: var(--fs-sm);
  }
  img,
  i {
    flex: none;
    width: 20px;
    height: 20px;
    border-radius: 50%;
  }
  .md img,
  .md i {
    width: 32px;
    height: 32px;
  }
  .md .n {
    font-size: var(--fs-md);
    font-weight: 600;
    color: var(--fg-0);
  }
  i {
    background: var(--bg-3);
  }
  .n {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .spirit .n {
    color: var(--c-spirit);
  }
  .have .n,
  .have.md .n {
    color: var(--ok);
    font-weight: 700;
  }
  .have .n::after {
    content: " ✓";
    color: var(--ok);
  }
  .dim {
    opacity: 0.55;
  }
  .lv {
    flex: none;
    padding: 0 5px;
    border: 1px solid var(--line-2);
    border-radius: 9px;
    color: var(--ok);
    font-size: var(--fs-xs);
    line-height: 16px;
    white-space: nowrap;
  }
  .lv.locked {
    color: var(--bad);
  }
  .note {
    color: var(--fg-3);
    font-size: var(--fs-xs);
    white-space: nowrap;
  }
</style>
