<script lang="ts">
  import type { Diff } from "./diff";
  import { hub } from "./hub.svelte";

  /** What came and went between two readings of a build. */
  let { diff, most = 6 }: { diff: Diff; most?: number } = $props();
  let all = $state(false);
  const big = (ids: number[]) => ids.map((id) => hub.model?.nodes.get(id)).filter((n) => n && (n.kind === "notable" || n.kind === "keystone")).map((n) => n!.name);
  const passives = (ids: number[], verb: string) => {
    if (!ids.length) return [];
    const names = big(ids);
    return [`${ids.length} ${ids.length === 1 ? "passive" : "passives"} ${verb}${names.length ? `: ${names.slice(0, 4).join(", ")}${names.length > 4 ? ` and ${names.length - 4} more` : ""}` : ""}`];
  };
  const rows = $derived([
    ...diff.added.map((text) => ({ sign: "+", text })),
    ...passives(diff.nodesIn, "taken").map((text) => ({ sign: "+", text })),
    ...diff.removed.map((text) => ({ sign: "−", text })),
    ...passives(diff.nodesOut, "given back").map((text) => ({ sign: "−", text })),
  ]);
</script>

<ul>
  {#if diff.level}<li><b>Level {diff.level[0]} to {diff.level[1]}</b></li>{/if}
  {#each all ? rows : rows.slice(0, most) as r (r.sign + r.text)}<li><i class={r.sign === "+" ? "up" : "down"}>{r.sign}</i> {r.text}</li>{/each}
</ul>
{#if rows.length > most}<button class="btn sm ghost" onclick={() => (all = !all)}>{all ? "Show less" : `${rows.length - most} more`}</button>{/if}

<style>
  ul {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
    font-size: var(--fs-sm);
    line-height: 1.55;
  }
  i {
    display: inline-block;
    width: 12px;
    font-style: normal;
    font-weight: 700;
  }
  .up {
    color: var(--ok);
  }
  .down {
    color: var(--bad);
  }
</style>
