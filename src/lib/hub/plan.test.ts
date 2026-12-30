import assert from "node:assert/strict";
import { test } from "node:test";
import { blendTree, commonest, steps } from "./plan";

type N = { id: number; kind: "normal" | "notable" | "classStart" | "ascStart"; asc: string | null; links: number[]; hidden: boolean };

function tree(edges: [number, number][], extra: Record<number, Partial<N>> = {}) {
  const nodes = new Map<number, N>();
  const at = (id: number) => {
    if (!nodes.has(id)) nodes.set(id, { id, kind: "normal", asc: null, links: [], hidden: false, ...extra[id] });
    return nodes.get(id)!;
  };
  for (const [a, b] of edges) {
    at(a).links.push(b);
    at(b).links.push(a);
  }
  return nodes;
}

const notable = { kind: "notable" } as const;
// Two ways from the start 1 to notable 9: 2-3-9 and 4-5-9. Notable 7 hangs off 5 through 6.
const nodes = tree([[1, 2], [2, 3], [3, 9], [1, 4], [4, 5], [5, 9], [5, 6], [6, 7]], { 1: { kind: "classStart" }, 9: notable, 7: notable });

test("a path follows the nodes the builds take, not just the shortest way", () => {
  const share = new Map([[9, 1], [4, 1], [5, 1], [2, 0.2], [3, 0.2]]);
  assert.deepEqual(steps(nodes, share, new Set([1]), 0.5), [{ target: 9, path: [4, 5, 9], share: 1, worth: 1 }]);
});

test("a step the builds agree on beats one behind nodes nobody takes", () => {
  const share = new Map([[9, 0.8], [4, 0.8], [5, 0.8], [7, 1]]);
  assert.deepEqual(steps(nodes, share, new Set([1]), 0.5).map((s) => s.target), [9, 7]);
});

test("taken nodes and picks under the threshold are left out", () => {
  const share = new Map([[9, 1], [7, 0.4]]);
  assert.deepEqual(steps(nodes, share, new Set([1, 4, 5, 9]), 0.5), []);
});

test("the blended tree stays connected and within its points", () => {
  const share = new Map([[4, 1], [5, 1], [9, 1], [6, 0.6], [7, 0.6], [2, 0.6]]);
  const paths = blendTree(nodes, share, [1], { main: 5, ascendancy: 0 }, 0.5);
  assert.deepEqual(paths, [[4, 5, 9], [6, 7]]);
  assert.equal(blendTree(nodes, share, [1], { main: 4, ascendancy: 0 }, 0.5).flat().length, 4);
});

test("ascendancy passives spend their own points and never lead out of the ascendancy", () => {
  const asc = { asc: "Pathfinder" };
  const map = tree([[1, 2], [20, 21], [21, 22], [22, 2]], { 1: { kind: "classStart" }, 20: { kind: "ascStart", ...asc }, 21: asc, 22: { ...asc, ...notable }, 2: notable });
  const share = new Map([[21, 1], [22, 1], [2, 1]]);
  assert.deepEqual(blendTree(map, share, [1, 20], { main: 1, ascendancy: 2 }, 0.5), [[2], [21, 22]]);
  assert.deepEqual(blendTree(map, share, [1, 20], { main: 1, ascendancy: 1 }, 0.5), [[2], [21]]);
});

test("commonest takes the first of a tie", () => {
  assert.equal(commonest(["a", "b", "b", "a"]), "a");
  assert.equal(commonest([]), null);
});
