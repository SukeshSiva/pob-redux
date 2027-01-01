/** A watchlist as one link. Everything is after the #, which a browser never sends: whoever opens it lands on this app's page, and the app reads the rest. */
const PAGE = "https://github.com/SukeshSiva/pob-redux#watchlist=";
const MOST = 60;
export type Shared = { source: string; label: string; rank: number };

const linked = (source: unknown): source is string => typeof source === "string" && /^(https:\/\/[^\s]+|community:[\w-]+)$/.test(source) && source.length < 2000;

/** Only builds with a link of their own can go in; the others stay with their owner. */
export function shareLink(list: Shared[]): { url: string; count: number; left: number } {
  const ok = list.filter((r) => linked(r.source)).slice(0, MOST);
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, b: ok.map((r) => [r.source, r.label.slice(0, 120), r.rank]) }));
  const code = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return { url: PAGE + code, count: ok.length, left: list.length - ok.length };
}

/** The builds in a shared link, or null when it is something else. */
export function readShared(link: string): Shared[] | null {
  const at = link.indexOf("#watchlist=");
  if (at < 0) return null;
  try {
    const raw = atob(link.slice(at + 11).replace(/-/g, "+").replace(/_/g, "/"));
    const { b } = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))));
    if (!Array.isArray(b)) throw 0;
    const list = b.filter((r) => Array.isArray(r) && linked(r[0])).slice(0, MOST);
    return list.map(([source, label, rank]) => ({ source, label: typeof label === "string" ? label.slice(0, 120) : "", rank: Number.isInteger(rank) && rank >= 1 && rank <= 5 ? rank : 1 }));
  } catch {
    throw new Error("This watchlist link is cut off or damaged. Copy the whole link and try again.");
  }
}
