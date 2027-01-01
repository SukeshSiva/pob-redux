type Swap = { groupIndex: number; gemIndex: number; fromName: string; to: { name: string } };

/** A gem that only moved to another socket is no change: "A for B" with "B for C" is "A for C". */
export function net<T extends Swap>(swaps: T[], join: (first: T, second: T) => T): T[] {
  const out = [...swaps];
  for (;;) {
    const i = out.findIndex((a) => out.some((b) => b !== a && b.groupIndex === a.groupIndex && b.to.name === a.fromName));
    if (i < 0) return out;
    const a = out[i]!;
    const b = out.find((x) => x !== a && x.groupIndex === a.groupIndex && x.to.name === a.fromName)!;
    const both = join(a, b);
    out.splice(i, 1);
    const j = out.indexOf(b);
    if (both.fromName === both.to.name) out.splice(j, 1);
    else out[j] = both;
  }
}
