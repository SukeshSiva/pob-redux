import { differences, type Diff } from "./diff";
import { entries, type Past } from "./journal";
import type { Reference } from "./types";

const KEY = "pob-redux:hub-journal";

/** What changed: on your character between readings, and in a guide when its author edits it. */
class Journal {
  past = $state.raw<Past[]>([]);
  readonly entries = $derived(entries(this.past));

  /** By a build's source: what its author changed the last time it was read and anything was different. */
  guides = $state.raw<Record<string, { at: number; since: number; diff: Diff }>>({});

  constructor() {
    try {
      this.guides = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    } catch {}
  }
  /** Notes what a refresh brought; says whether that was anything. */
  read(before: Reference, after: Reference): boolean {
    const diff = differences(before, after);
    if (diff) this.keep({ ...this.guides, [after.source]: { at: Date.now(), since: before.modified, diff } });
    return !!diff;
  }
  forget(source: string) {
    const { [source]: _, ...rest } = this.guides;
    this.keep(rest);
  }
  private keep(guides: Journal["guides"]) {
    this.guides = guides;
    localStorage.setItem(KEY, JSON.stringify(guides));
  }
}
export const journal = new Journal();
