import { engine } from "$lib/engine.svelte";
import { build } from "$lib/state/build.svelte";
import type { Move } from "./hub.svelte";
import { deltaMoves, scoreOf } from "./gear.svelte";

export type Worth = { score: number; moves: Move[]; needs: string[] };
type Ask = { name: string; slot?: string; text: () => string | Promise<string> };

/** What an item would do for the open build if you wore it, tried one after the other and kept until the build changes. */
class WorthOf {
  by = $state.raw<Record<string, Worth | null>>({});
  left = $state(0);
  private at = "";
  private queue = new Map<string, Ask>();
  private running = false;

  want(list: Ask[]) {
    const now = `${build.info?.generation}:${build.rev}`;
    if (this.at !== now) {
      this.at = now;
      this.by = {};
    }
    // Only what is on screen now is worth the engine's time.
    this.queue = new Map(list.filter((a) => !(a.name in this.by)).map((a) => [a.name, a]));
    this.left = this.queue.size;
    if (!this.running) void this.run();
  }
  private async run() {
    this.running = true;
    for (;;) {
      const next = this.queue.values().next().value;
      if (!next) break;
      this.queue.delete(next.name);
      const at = this.at;
      let found: Worth | null = null;
      try {
        const p = await engine.previewItem(await next.text(), next.slot);
        found = { score: scoreOf(p), moves: deltaMoves(p), needs: p.requirementsShort };
      } catch {}
      if (at === this.at) this.by = { ...this.by, [next.name]: found };
      this.left = this.queue.size;
    }
    this.running = false;
  }
}
export const worth = new WorthOf();
