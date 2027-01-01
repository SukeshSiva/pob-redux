import type { TNode } from "$lib/tree/model";

export type Todo = { kind: "tree" | "skills" | "items"; text: string; level: number };
type Nodes = ReadonlyMap<number, Pick<TNode, "id" | "kind" | "name">>;

/** What is left to do in the game for a build, in the order it opens up: passives to the next big one, then gems, then gear. */
export function todos(p: {
  guide: [number, number][];
  nodes: Nodes | null;
  taken: ReadonlySet<number>;
  gems: { name: string; isNew: boolean; links: string[] }[];
  gear: { slot: string; name: string }[];
  gemLevel: (name: string) => number;
}): Todo[] {
  const out: Todo[] = [];
  let run = 0;
  for (const [id, level] of p.guide) {
    const n = p.nodes?.get(id);
    if (!n || p.taken.has(id) || n.kind === "classStart" || n.kind === "ascStart") continue;
    run++;
    if (n.kind !== "notable" && n.kind !== "keystone" && n.kind !== "socket") continue;
    out.push({ kind: "tree", level, text: run === 1 ? `Take ${n.name}` : `Take ${run} passives, up to ${n.name}` });
    run = 0;
  }
  if (run) out.push({ kind: "tree", level: p.guide.at(-1)![1], text: run === 1 ? "Take 1 more passive" : `Take ${run} more passives` });
  for (const g of p.gems) {
    if (g.isNew) out.push({ kind: "skills", level: p.gemLevel(g.name), text: `Get ${g.name}` });
    for (const l of g.links) out.push({ kind: "skills", level: p.gemLevel(l), text: `Socket ${l} into ${g.name}` });
  }
  const order = { tree: 0, skills: 1, items: 2 };
  out.sort((a, b) => a.level - b.level || order[a.kind] - order[b.kind]);
  return [...out, ...p.gear.map((g): Todo => ({ kind: "items", level: 0, text: `${g.slot}: ${g.name}` }))];
}
