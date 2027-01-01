import type { Plan } from "./types";

/** AI versions are files next to the build they came from: "Version 1 (AI enhanced)", then "Version 1 (AI enhanced 2)". */
const AI = /^(.+) \(AI enhanced(?: (\d+))?\)$/;

/** The build an AI version belongs to and which one it is; null for a build of your own. */
export function aiOf(name: string): { base: string; n: number } | null {
  const m = AI.exec(name);
  return m && { base: m[1]!, n: Number(m[2] ?? 1) };
}
export const aiName = (base: string, n: number) => `${base} (AI enhanced${n > 1 ? ` ${n}` : ""})`;

const together = (a: Plan, b: Plan) => a.owner === b.owner && a.project === b.project;
/** The AI versions of a build, oldest first. */
export const aiUnder = (base: Plan, all: readonly Plan[]) =>
  all
    .filter((p) => together(p, base) && aiOf(p.name)?.base === base.name)
    .sort((a, b) => aiOf(a.name)!.n - aiOf(b.name)!.n);
/** The build of your own behind an AI version. */
export const behind = (p: Plan, all: readonly Plan[]) => all.find((b) => together(b, p) && b.name === aiOf(p.name)?.base) ?? null;
/** The next number, so that a new one never takes the name of one that is still there. */
export const nextAi = (base: Plan, all: readonly Plan[]) => Math.max(0, ...aiUnder(base, all).map((p) => aiOf(p.name)!.n)) + 1;
