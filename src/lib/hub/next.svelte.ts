import { build } from "$lib/state/build.svelte";
import { loadTree } from "$lib/tree/load";
import type { TreeModel } from "$lib/tree/model";
import { hub } from "./hub.svelte";
import { steps } from "./plan";
import type { Gain } from "./types";

export type NextPick = { id: number; name: string; stats: string[]; path: number[]; builds: number; total: number; heat: number | undefined; damage: number | null; defence: number | null; worth: number; /** Paid with ascendancy points, which only the trials give. */ asc: boolean; /** An ascendancy passive with no such point to spend. */ later: boolean };

/** What a point spent this way is worth: measured gain first, then how many builds agree. */
export const worthOf = (g: Gain | undefined, share: number, length: number) => (Math.min(g?.damage ?? 0, 1) + Math.min(g?.defence ?? 0, 1) * 0.7 + share * 0.05) / length;

export async function rankNext(model: TreeModel, limit = 8): Promise<NextPick[]> {
  const total = hub.onTree.length;
  const tree = build.tree;
  if (!total || !tree) return [];
  const taken = new Set(tree.allocatedNodes);
  const share = hub.nodeShares;
  // Nodes without a single taken neighbour in the open ascendancy have no route, so other ascendancies drop out here.
  const found = steps(model.nodes, share, taken, total > 2 ? 0.34 : 0.01).filter((s) => s.path.length <= 8).slice(0, 24);
  if (!found.length) return [];
  const gains = new Map((await hub.gains(found.map((s) => s.path))).map((g) => [g.id, g]));
  return found
    .map((s) => {
      const n = model.nodes.get(s.target)!;
      const g = gains.get(s.target);
      return { id: s.target, name: n.name, stats: n.stats, path: s.path, builds: hub.nodeCounts.get(s.target) ?? 0, total, heat: hub.shares?.get(s.target), damage: g?.damage ?? null, defence: g?.defence ?? null, worth: worthOf(g, s.share, s.path.length), asc: !!n.asc, later: !!n.asc && (hub.spare?.ascendancy ?? 0) <= 0 };
    })
    .sort((a, b) => Number(a.later) - Number(b.later) || b.worth - a.worth)
    .slice(0, limit);
}

/** The best passives to take next, kept current while a screen shows them. */
class Next {
  picks = $state.raw<NextPick[]>([]);
  busy = $state(false);
  private seq = 0;
  private done = "";

  async load() {
    const key = `${build.info?.generation}:${build.rev}:${(hub.spare?.ascendancy ?? 0) > 0}:${hub.level}:${hub.onTree.map((s) => `${s.id}*${s.rank}`).join()}`;
    if (key === this.done || !build.tree) return;
    this.done = key;
    const seq = ++this.seq;
    this.busy = true;
    try {
      const { model } = await loadTree(build.tree.treeVersion);
      const picks = await rankNext(model);
      if (seq === this.seq) this.picks = picks;
    } catch {
      if (seq === this.seq) this.done = "";
    }
    if (seq === this.seq) this.busy = false;
  }
}
export const next = new Next();

