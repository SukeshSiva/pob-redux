import type { TNode } from "$lib/tree/model";

type Nodes = ReadonlyMap<number, Pick<TNode, "id" | "kind" | "asc" | "links" | "hidden">>;

export type Step = {
  target: number;
  /** From the first node beside the allocated tree to the target, in the order to allocate. */
  path: number[];
  /** Share of builds that take the target. */
  share: number;
  /** Mean share over the path, so a detour nobody takes ranks low. */
  worth: number;
};

const GOALS = new Set(["notable", "keystone", "socket"]);

const walkable = (n: Nodes extends ReadonlyMap<number, infer N> ? N | undefined : never) =>
  !!n && !n.hidden && n.kind !== "classStart" && n.kind !== "ascStart" && n.kind !== "onlyImage" && n.kind !== "mastery";

/** The cheapest way from the taken nodes to every other, where a node costs less the more builds take it. */
function reach(nodes: Nodes, share: ReadonlyMap<number, number>, taken: ReadonlySet<number>) {
  const cost = new Map<number, number>();
  const from = new Map<number, number>();
  const heap: [number, number][] = [];
  const push = (c: number, id: number) => {
    let i = heap.push([c, id]) - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (heap[up]![0] <= heap[i]![0]) break;
      [heap[up], heap[i]] = [heap[i]!, heap[up]!];
      i = up;
    }
  };
  const pop = () => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        let low = i;
        for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c]![0] < heap[low]![0]) low = c;
        if (low === i) break;
        [heap[low], heap[i]] = [heap[i]!, heap[low]!];
        i = low;
      }
    }
    return top;
  };
  for (const id of taken) {
    cost.set(id, 0);
    push(0, id);
  }
  while (heap.length) {
    const [c, id] = pop();
    if (c > cost.get(id)!) continue;
    const node = nodes.get(id);
    if (!node) continue;
    for (const next of node.links) {
      const n = nodes.get(next);
      if (!walkable(n) || taken.has(next) || n!.asc !== node.asc) continue;
      const total = c + 1.25 - (share.get(next) ?? 0);
      if (total < (cost.get(next) ?? Infinity)) {
        cost.set(next, total);
        from.set(next, id);
        push(total, next);
      }
    }
  }
  return from;
}

function pathTo(target: number, from: ReadonlyMap<number, number>, taken: ReadonlySet<number>): number[] | null {
  const path: number[] = [];
  for (let id: number | undefined = target; id !== undefined && !taken.has(id); id = from.get(id)) path.unshift(id);
  return path.length && from.has(path[0]!) ? path : null;
}

/** Finds the way from the taken nodes to any other, or null when there is none. */
export function router(nodes: Nodes, share: ReadonlyMap<number, number>, taken: ReadonlySet<number>): (id: number) => number[] | null {
  const from = reach(nodes, share, taken);
  return (id) => pathTo(id, from, taken);
}

/** Passives that at least `least` of the builds take and the tree lacks, best first. */
export function steps(nodes: Nodes, share: ReadonlyMap<number, number>, taken: ReadonlySet<number>, least: number, all = false): Step[] {
  const route = router(nodes, share, taken);
  const out: Step[] = [];
  for (const [id, s] of share) {
    const n = nodes.get(id);
    if (s < least || taken.has(id) || !walkable(n) || (!all && !GOALS.has(n!.kind))) continue;
    const path = route(id);
    if (path) out.push({ target: id, path, share: s, worth: path.reduce((sum, p) => sum + (share.get(p) ?? 0), 0) / path.length });
  }
  return out.sort((a, b) => b.worth - a.worth || b.share - a.share || a.path.length - b.path.length || a.target - b.target);
}

/** Grows a tree from `start` by the best step each time until the points or the agreed passives run out. */
export function blendTree(nodes: Nodes, share: ReadonlyMap<number, number>, start: Iterable<number>, points: { main: number; ascendancy: number }, least: number): number[][] {
  const taken = new Set(start);
  const left = { ...points };
  const paths: number[][] = [];
  for (const all of [false, true]) {
    for (;;) {
      const step = steps(nodes, share, taken, least, all).find((s) => s.path.length <= (nodes.get(s.target)!.asc ? left.ascendancy : left.main));
      if (!step) break;
      if (nodes.get(step.target)!.asc) left.ascendancy -= step.path.length;
      else left.main -= step.path.length;
      for (const id of step.path) taken.add(id);
      paths.push(step.path);
    }
  }
  return paths;
}

/** The value most builds share; ties go to the first. */
export function commonest<T>(values: Iterable<T>): T | null {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: T | null = null;
  for (const [v, n] of counts) if (best === null || n > counts.get(best)!) best = v;
  return best;
}
