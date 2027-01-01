import { engine, gggTradeRequest, type TradeResult } from "$lib/engine.svelte";
import { ggg } from "$lib/state/ggg.svelte";
import { runTradeSearch, TradeStopped } from "$lib/trade-search";
import { message } from "./hub.svelte";
import { league } from "./shop";

const KEY = "pob-redux:hub-prices";
/** Prices move by the hour; older ones are looked up again. */
const FRESH = 6 * 3_600_000;
export type Price = { at: number; league: string; amount: number; currency: string; /** In exalted orbs, or null when the currency has no known rate. */ exalted: number | null } | { at: number; league: string; none: true };
export type Ask = { name: string; raw: string; slot: string };

/** What things sell for now: the cheapest listing on the official trade site, asked with the user's own sign-in. */
class Prices {
  by = $state.raw<Record<string, Price>>({});
  /** What is being looked up. */
  step = $state<string | null>(null);
  wait = $state(0);
  error = $state<string | null>(null);
  private stopped = false;
  private rates: Record<string, number> | null = null;
  private ratesFor = "";

  constructor() {
    try {
      this.by = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    } catch {}
  }
  readonly allowed = $derived(ggg.account?.trade === true);
  stop = () => (this.stopped = true);

  async load(list: Ask[], again = false) {
    if (this.step) return;
    this.stopped = false;
    this.error = null;
    this.step = "Looking up the league";
    try {
      const where = await league();
      if (this.ratesFor !== where) {
        // PoB gives each currency's worth in the league's base currency.
        this.rates = (await engine.tradeRates({ league: where, realm: "poe2" }).catch(() => null))?.rates ?? null;
        this.ratesFor = where;
      }
      const old = list.filter((a) => again || this.by[a.name]?.league !== where || Date.now() - this.by[a.name]!.at > FRESH);
      for (const [i, a] of old.entries()) {
        if (this.stopped) return;
        this.step = `${a.name} (${i + 1} of ${old.length})`;
        const found = await this.cheapest(a, where);
        const price: Price = found ? { at: Date.now(), league: where, amount: found.amount, currency: found.currency, exalted: this.inExalted(found) } : { at: Date.now(), league: where, none: true };
        this.by = { ...this.by, [a.name]: price };
        localStorage.setItem(KEY, JSON.stringify(this.by));
      }
    } catch (e) {
      if (!(e instanceof TradeStopped)) this.error = message(e);
    } finally {
      this.step = null;
      this.wait = 0;
    }
  }
  private inExalted(r: TradeResult): number | null {
    const [own, ex] = [this.rates?.[r.currency], this.rates?.exalted ?? 1];
    return r.currency === "exalted" ? r.amount : own ? (r.amount * own) / ex : null;
  }
  private async cheapest(a: Ask, where: string): Promise<TradeResult | null> {
    const target = { raw: a.raw, slot: a.slot };
    const info = await engine.buySimilarInfo(target);
    const off = { checked: false, min: null, max: null };
    const { url } = await engine.buySimilarUrl({ ...target, realm: info.realms[0]!, league: where, listed: 1, baseType: !info.unique, ilvlMin: null, ilvlMax: null, defences: info.defences.map(() => off), mods: info.mods.map(() => off) });
    const state = await runTradeSearch({
      start: () => engine.tradeResultsStart({ slotName: info.compareSlot ?? a.slot, url, similar: true, league: where, realm: "poe2", sort: "Weight" }),
      reply: engine.tradeResultsReply,
      send: gggTradeRequest,
      stopped: () => this.stopped,
      waiting: (s) => (this.wait = s),
    });
    if (state.error && !state.error.includes("No Matching Results")) throw new Error(state.error);
    const worth = (r: TradeResult) => this.inExalted(r) ?? Infinity;
    return (state.results ?? []).reduce<TradeResult | null>((a, b) => (!a || worth(b) < worth(a) ? b : a), null);
  }
}
export const prices = new Prices();
