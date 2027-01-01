import { invoke } from "@tauri-apps/api/core";
import { plugins } from "$lib/state/plugins.svelte";

type Rule = { name: string; action: string; base_types: string[]; classes: string[]; rarity: string | null; min_item_level: number | null; look: Record<string, unknown> };
const MINE = "My plan: ";
const call = <T>(command: string, args: Record<string, unknown>) => invoke<T>("plugin_call", { plugin: "loot-filter", command, args });

/** The rules that make a plan's items stand out. Rules of the user's own stay as they are, after these. */
export function planRules(old: Rule[], uniques: string[], bases: string[], known: ReadonlySet<string>): Rule[] {
  const rule = (name: string, list: string[], rarity: string | null): Rule[] => {
    const base_types = [...new Set(list)].filter((b) => known.has(b)).sort();
    return base_types.length ? [{ name: MINE + name, action: "highlight", base_types, classes: [], rarity, min_item_level: null, look: {} }] : [];
  };
  return [...rule("uniques", uniques, "Unique"), ...rule("bases", bases, "Rare"), ...old.filter((r) => !r.name.startsWith(MINE))];
}

/** Puts the plan's items at the top of the loot filter. Writing the filter for the game stays a click in its own tab. */
export async function highlightPlan(uniques: string[], bases: string[]): Promise<number> {
  if (!plugins.on("loot-filter")) await plugins.set("loot-filter", true);
  const { settings, items } = await call<{ settings: { rules: Rule[] }; items: string[] }>("loot_filter_get", { buildLoaded: true });
  const rules = planRules(settings.rules, uniques, bases, new Set(items));
  await call("loot_filter_set", { patch: { rules } });
  return rules.filter((r) => r.name.startsWith(MINE)).reduce((n, r) => n + r.base_types.length, 0);
}
