import { engine } from "$lib/engine.svelte";
import { game } from "$lib/state/game.svelte";
import { tradeWindow } from "$lib/state/trade.svelte";

/** The league picked last in PoB's own trade tools, or the newest one. */
export async function league(): Promise<string> {
  let saved: string | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(`pob-redux:buy-similar:${game.current}`) ?? "{}").league ?? localStorage.getItem("pob-redux:trade-league");
  } catch {}
  const leagues = await engine.tradeLeagues().then((r) => r.leagues, () => []);
  return leagues.find((l) => l.id === saved)?.id ?? leagues[0]?.id ?? "Standard";
}

/** Opens a search for anything in a slot that has these affixes, each at no less than `share` of its roll. */
export async function shopFor(raw: string, slot: string, share = 0.7) {
  const target = { raw, slot };
  const [info, where] = await Promise.all([engine.buySimilarInfo(target), league()]);
  const off = { checked: false, min: null, max: null };
  const mods = info.mods.map((m) => (m.searchable ? { checked: true, min: m.ranged && typeof m.value === "number" ? Math.floor(m.value * share) : null, max: null } : off));
  if (!mods.some((m) => m.checked)) throw new Error("The trade site can't search for these affixes.");
  const { url } = await engine.buySimilarUrl({ ...target, realm: info.realms[0]!, league: where, listed: 1, baseType: false, ilvlMin: null, ilvlMax: null, defences: info.defences.map(() => off), mods });
  await tradeWindow.open(url);
}

/** Opens the trade site on an item: a unique by its name, anything else by its base. */
export async function shop(raw: string, slot: string, unique: boolean) {
  const target = { raw, slot };
  const [info, where] = await Promise.all([engine.buySimilarInfo(target), league()]);
  const off = { checked: false, min: null, max: null };
  const { url } = await engine.buySimilarUrl({ ...target, realm: info.realms[0]!, league: where, listed: 1, baseType: !unique, ilvlMin: null, ilvlMax: null, defences: info.defences.map(() => off), mods: info.mods.map(() => off) });
  await tradeWindow.open(url);
}
