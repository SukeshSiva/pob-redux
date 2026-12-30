<script lang="ts">
  import TreeCanvas, { type TreeGraph } from "$lib/components/TreeCanvas.svelte";
  import { build } from "$lib/state/build.svelte";
  import { goTo } from "$lib/state/tabs.svelte";
  import { LINE } from "$lib/tree/art";
  import { DrawList, cssColor } from "$lib/tree/gl";
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { loadTree, type LoadedTree } from "$lib/tree/load";
  import { glPut, weather } from "$lib/tree/scene";
  import { hub } from "./hub.svelte";
  import { withAscendancyOnHub } from "$lib/tree/model";

  let tree = $state.raw<LoadedTree | null>(null);
  $effect(() => {
    const v = build.tree?.treeVersion;
    if (!v) return;
    let live = true;
    void loadTree(v).then((t) => live && (tree = t), () => {});
    return () => {
      live = false;
    };
  });

  const asc = $derived(build.info?.ascendClassName ?? null);
  const model = $derived(tree && withAscendancyOnHub(tree.model, asc));
  const taken = $derived(new Set(build.tree?.allocatedNodes ?? []));
  const graph = $derived.by<TreeGraph | null>(() => {
    if (!model) return null;
    const nodes = new Map<number, { x: number; y: number; r: number }>();
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const n of model.nodes.values()) {
      if (n.hidden || n.kind === "onlyImage" || n.kind === "mastery" || n.kind === "classStart" || (n.asc && n.asc !== asc)) continue;
      nodes.set(n.id, { x: n.x, y: n.y, r: n.r });
      if (!taken.has(n.id)) continue;
      // Framed on what is taken, so the picture is the build and not a mostly empty tree.
      [x0, y0, x1, y1] = [Math.min(x0, n.x), Math.min(y0, n.y), Math.max(x1, n.x), Math.max(y1, n.y)];
    }
    if (x0 > x1) [x0, y0, x1, y1] = [-2000, -2000, 2000, 2000];
    return { nodes, edges: model.edges.filter((e) => nodes.has(e.a) && nodes.has(e.b)).map((e) => ({ a: e.a, b: e.b, arc: e.arc })), bounds: [x0 - 500, y0 - 500, x1 + 500, y1 + 500] };
  });
  const layers = $derived.by(() => {
    if (!graph || !model) return {};
    // Your passives in the heatmap's colours: how many watched builds agree, white where none does.
    const shares = hub.shares;
    const share = (id: number) => shares?.get(id) ?? -1;
    const own = (t: number) => cssColor(!shares ? "#ffd76a" : t < 0 ? "#fff" : `rgb(${weather(t)})`);
    const [edges, nodes] = [new DrawList(), new DrawList()];
    const [plain, lit]: [number[], number[]] = [[], []];
    graph.edges.forEach((e, i) => (taken.has(e.a) && taken.has(e.b) ? lit : plain).push(i));
    const art = edges.layer();
    const cls = model.classes.find((c) => c.name === build.info?.className);
    if (cls?.bg && tree!.assets) {
      glPut(tree!.assets, art, (cls.hubAsc && cls.ascendancies.find((a) => a.name === asc)?.bg) || cls.bg, cls.bgX, cls.bgY, cls.bgHalf, cls.bgHalf);
      glPut(tree!.assets, art, "BGTree", cls.bgX, cls.bgY, cls.ringHalf, cls.ringHalf);
    }
    const l = edges.layer();
    l.edges(plain, [{ color: cssColor(LINE.Normal.inner), w: 5, min: 0.6 }]);
    for (const i of lit) l.edges([i], [{ color: own(Math.min(share(graph!.edges[i]!.a), share(graph!.edges[i]!.b))), w: 16, min: 1.8 }]);
    const [discs, icons] = [nodes.layer(), nodes.layer()];
    for (const id of graph.nodes.keys()) {
      const n = model.nodes.get(id)!;
      const on = taken.has(id);
      const size = n.size.base || n.size.overlay;
      discs.circle(n.x, n.y, { r: size, min: on ? 1.6 : 0.6, fill: true }, on ? own(share(id)) : [0.2, 0.2, 0.22, 1]);
      const icon = on && n.size.base > 0 && n.icon ? tree!.assets?.rect(n.icon, false) : undefined;
      if (icon) icons.sprite(icon.file, icon, n.x, n.y, size, size, { circle: true });
    }
    return { below: edges, nodes };
  });
</script>

{#if graph && tree}
  {#key `${build.info?.generation}`}
    <TreeCanvas {graph} {layers} sheet={(file: string) => convertFileSrc(file, "pobasset")} label="Your passive tree" onnode={(id: number) => goTo("tree", { view: "tree", node: id, name: model?.nodes.get(id)?.name ?? "" })}>
      {#snippet tooltip(id: number)}
        {const n = $derived(model!.nodes.get(id)!)}
        <b>{n.name}</b>
        {#each n.stats as s, i (i)}<div>{s}</div>{/each}
      {/snippet}
    </TreeCanvas>
  {/key}
{/if}
