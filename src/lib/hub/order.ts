/** Names in the order they were put in; ones never moved keep their own order, after the rest. */
export function arranged<T>(list: T[], name: (x: T) => string, kept: readonly string[]): T[] {
  const at = new Map(kept.map((n, i) => [n, i]));
  const place = (x: T) => at.get(name(x)) ?? kept.length;
  return [...list].sort((a, b) => place(a) - place(b));
}

/** The order after `name` is dropped on `onto`: it takes that place, and what was there makes room. `shown` is the list it happened in. */
export function dropped(shown: readonly string[], kept: readonly string[], name: string, onto: string): string[] {
  const full = [...new Set([...kept, ...shown])];
  const [from, to] = [full.indexOf(name), full.indexOf(onto)];
  if (from < 0 || to < 0 || from === to) return full;
  full.splice(from, 1);
  full.splice(to, 0, name);
  return full;
}
