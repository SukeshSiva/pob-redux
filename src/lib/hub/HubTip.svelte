<script lang="ts">
  import PobTooltip from "$lib/components/PobTooltip.svelte";
  import { build } from "$lib/state/build.svelte";
  import ItemCard from "./ItemCard.svelte";
  import { tip } from "./tip.svelte";

  // A card must not outlive the screen it was opened from.
  $effect(() => {
    void build.view;
    void build.info?.generation;
    tip.hide();
  });
</script>

<ItemCard />
{#if tip.tip && tip.anchor}
  <PobTooltip lines={tip.tip.lines} header={tip.tip.header} runic={tip.tip.runic} uniqueGem={tip.tip.uniqueGem} itemArt={tip.tip.itemArt} x={tip.anchor.right + 10} y={tip.anchor.top} width={460} anchor={tip.anchor} />
{/if}
