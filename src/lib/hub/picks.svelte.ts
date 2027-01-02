import { invoke } from "@tauri-apps/api/core";
import { plugins } from "$lib/state/plugins.svelte";
import { hub } from "./hub.svelte";
import type { LootItem } from "./loot";

export type Picked = Pick<LootItem, "key" | "name" | "base" | "unique">;
type Look = { base: string | null; on: boolean; saved: boolean };
const KEY = "pob-redux:hub-loot";

/** The items to highlight when they drop, per character, and the filter file they go into. */
class Picks {
  private all = $state.raw<Record<string, Picked[]>>({});
  /** The bases the game has; a filter with a name the game does not know is refused whole. */
  known = $state.raw<ReadonlySet<string>>(new Set());
  look = $state.raw<Look | null>(null);
  busy = $state(false);
  /** What the filter in the game was last written with, to tell when the ticks moved on. */
  private written = $state<Record<string, string>>({});
  private folders: string[] = [];

  constructor() {
    try {
      ({ all: this.all, written: this.written } = { all: {}, written: {}, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") });
    } catch {}
  }
  private who = () => hub.owner ?? "";
  readonly list = $derived(this.all[hub.owner ?? ""] ?? []);
  readonly keys = $derived(new Set(this.list.map((p) => p.key)));
  readonly stale = $derived(!this.look?.saved || this.written[hub.owner ?? ""] !== [...this.keys].sort().join("|"));

  private keep() {
    localStorage.setItem(KEY, JSON.stringify({ all: this.all, written: this.written }));
  }
  /** Ticks or unticks any number of items at once. */
  set(items: Picked[], on: boolean) {
    const keys = new Set(items.map((i) => i.key));
    const rest = this.list.filter((p) => !keys.has(p.key));
    this.all = { ...this.all, [this.who()]: on ? [...rest, ...items.map(({ key, name, base, unique }) => ({ key, name, base, unique }))] : rest };
    this.keep();
  }

  async load() {
    if (!plugins.on("loot-filter")) await plugins.set("loot-filter", true);
    const got = await invoke<{ items: string[]; folders: string[] }>("plugin_call", { plugin: "loot-filter", command: "loot_filter_get", args: { buildLoaded: false } });
    this.known = new Set(got.items);
    this.folders = got.folders;
    this.look = await hub.call<Look>("loot", { folders: this.folders });
  }
  async save() {
    this.busy = true;
    try {
      const fit = this.list.filter((p) => this.known.has(p.base));
      const bases = (unique: boolean) => fit.filter((p) => p.unique === unique).map((p) => p.base);
      await hub.call("loot_save", { folders: this.folders, uniques: bases(true), bases: bases(false) });
      this.written = { ...this.written, [this.who()]: [...this.keys].sort().join("|") };
      this.keep();
      this.look = await hub.call<Look>("loot", { folders: this.folders });
    } finally {
      this.busy = false;
    }
  }
}
export const picks = new Picks();

if (import.meta.env.DEV) Object.assign((window as unknown as { dev: object }).dev, { picks });
