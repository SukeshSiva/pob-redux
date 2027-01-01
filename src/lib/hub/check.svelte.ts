import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { engine } from "$lib/engine.svelte";
import { stripPobText } from "$lib/pobtext";
import { build } from "$lib/state/build.svelte";
import { copiedItems } from "$lib/state/copied-items.svelte";
import { gameLocale } from "$lib/state/game-locale.svelte";
import { bench } from "./bench.svelte";
import { deltaMoves, gear, scoreOf } from "./gear.svelte";
import { message, type Move } from "./hub.svelte";
import { verdict, type Verdict } from "./levels";
import { family } from "./sockets";
import { matches } from "./targets";

export type Checked = { text: string; name: string; slot: string; verdict: Verdict; moves: Move[]; needs: string[]; have: number; of: number; wanted: boolean };

/** An item copied in the game, against the build that is open: worn in the slot where it helps most. */
class Check {
  last = $state.raw<Checked | null>(null);
  error = $state<string | null>(null);
  busy = $state(false);
  private seen: number | null = null;

  /** Follows what is copied in the game while that is switched on. */
  follow() {
    const item = copiedItems.items.filter((i) => i.kind === "pob").reduce<(typeof copiedItems.items)[number] | null>((a, b) => (!a || b.id > a.id ? b : a), null);
    if (this.seen === null) {
      this.seen = item?.id ?? 0;
      return;
    }
    if (!item || item.id <= this.seen) return;
    this.seen = item.id;
    void this.run(item.text);
  }
  async paste() {
    const copied = (await readText().catch(() => "")).trim();
    if (!copied) return void (this.error = "Hover an item in the game, press Ctrl+C, then press this.");
    await this.run(copied, true);
  }
  async run(raw: string, foreign = false) {
    this.busy = true;
    this.error = null;
    try {
      const text = foreign ? (await engine.prepareItemPreview(await gameLocale.translateClipboardToEnglish(raw), build.info!.generation, true)).raw ?? raw : raw;
      let first;
      try {
        first = await engine.previewItem(text);
      } catch {
        throw new Error("That isn't a piece of gear. Hover one in the game and press Ctrl+C.");
      }
      const { slots } = await engine.listSlots();
      const others = slots.filter((s) => s.shown !== false && s.slot !== first.slot && family(s.slot) === family(first.slot)).map((s) => s.slot);
      let best = { p: first, score: scoreOf(first) };
      for (const slot of others) {
        const p = await engine.previewItem(text, slot).catch(() => null);
        if (p && scoreOf(p) > best.score) best = { p, score: scoreOf(p) };
      }
      if (!gear.rows.length) await gear.load();
      const wanted = gear.rows.find((r) => r.slot === best.p.slot)?.wanted ?? [];
      const name = stripPobText(best.p.item);
      const short = name.split(",")[0]!.trim();
      this.last = { text, name, slot: best.p.slot, verdict: verdict(best.score), moves: deltaMoves(best.p), needs: best.p.requirementsShort, ...matches(text, wanted), wanted: bench.goals.some((g) => g.name === short) };
    } catch (e) {
      this.error = message(e);
    } finally {
      this.busy = false;
    }
  }
}
export const check = new Check();
export const SAYS: Record<Verdict, string> = { better: "Better than yours", even: "About the same as yours", worse: "Worse than yours" };
