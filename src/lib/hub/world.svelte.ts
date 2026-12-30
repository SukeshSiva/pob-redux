import { find, fromCommunity } from "./links";
import { styles, type Candidate, type Style } from "./curate";
import { levelInName, type Snapshot } from "./levels";
import type { Reference } from "./types";

const KEY = "pob-redux:hub-world-3";
const WEEK = 7 * 86_400_000;
/** From here on a guide's part counts as an endgame setup. */
const ENDGAME = 65;
type Read = { at: number; ref: Reference };
export type Reader = (args: Record<string, unknown>) => Promise<Reference | undefined>;

/** The app's own watchlists: one per way of playing the class, each holding what the public guides for it do. */
class World {
  styles = $state.raw<Style[]>([]);
  on = $state.raw<string[]>([]);
  read = $state.raw<Record<string, Read>>({});
  /** The list being read now, by key. */
  busy = $state<string | null>(null);
  failed = $state.raw<Record<string, string>>({});

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      if (Array.isArray(saved.on)) this.on = saved.on;
      if (saved.read && typeof saved.read === "object") this.read = saved.read;
    } catch {}
  }
  private keep() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ on: this.on, read: this.read }));
    } catch {}
  }

  offer(pool: Candidate[]) {
    this.styles = styles(pool);
  }
  isOn = (key: string) => this.on.includes(key);
  set(keys: string[]) {
    this.on = keys;
    this.keep();
  }

  /** The guides of a list that have been read. */
  guides = (s: Style) => s.guides.flatMap((g) => (this.read[g.id] ? [{ guide: g, ...this.read[g.id]! }] : []));
  age = (s: Style) => Math.min(...this.guides(s).map((g) => g.at));

  /** Reads the guides of a list that are missing or older than a week. One bad guide does not stop the rest. */
  async load(s: Style, read: Reader, force = false) {
    if (this.busy) return;
    const old = s.guides.filter((g) => force || !this.read[g.id] || Date.now() - this.read[g.id]!.at > WEEK);
    if (!old.length) return;
    this.busy = s.key;
    try {
      for (const g of old) {
        try {
          const found = g.community ? await fromCommunity(g.community) : await find(g.url!);
          const { name: _name, id: _id, ...main } = found.main;
          const ref = await read({ ...main, source: g.id, label: `${g.author}: ${g.title}`, stages: found.stages });
          if (!ref) continue;
          this.read = { ...this.read, [g.id]: { at: Date.now(), ref } };
          const { [g.id]: _, ...failed } = this.failed;
          this.failed = failed;
          this.keep();
        } catch (e) {
          this.failed = { ...this.failed, [g.id]: String(e) };
        }
      }
    } finally {
      this.busy = null;
    }
  }
}
export const world = new World();

/** A guide shown on its own is split into its endgame versions, so what is core still shows against what varies. */
export function setups(r: Reference, alone: boolean): Snapshot[] {
  const whole = { name: r.label, level: r.level, nodes: r.nodes, skills: r.skills, exact: true };
  if (!alone) return [whole];
  const late = r.stages.filter((s) => s.nodes.length && (levelInName(s.name) ?? s.level) >= ENDGAME).map((s) => ({ ...s, exact: true }));
  const seen = new Set<string>();
  const unique = late.filter((s) => {
    const key = [...s.nodes].sort((a, b) => a - b).join();
    return !seen.has(key) && seen.add(key);
  });
  return unique.length ? unique.slice(-4) : [whole];
}
