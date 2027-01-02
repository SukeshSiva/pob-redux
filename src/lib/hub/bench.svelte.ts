import { engine, type GemInfo, type GemSearchRow, type SocketGroup } from "$lib/engine.svelte";
import { startItemDrag } from "$lib/item-drag.svelte";
import { build } from "$lib/state/build.svelte";
import { hub } from "./hub.svelte";
import { cutWith, family, MOST } from "./sockets";
import type { MustHave } from "./steps";
import { gemArt, tip } from "./tip.svelte";

export const nameOf = (g: GemInfo) => g.nameSpec || g.name || "Unknown gem";
export const lead = (g: SocketGroup) => g.gems.find((x) => !x.support) ?? g.gems[0]!;
/** What sits in a skill's sockets. */
export const inside = (g: SocketGroup) => g.gems.filter((x) => x !== lead(g));
const title = (g: SocketGroup) => nameOf(lead(g));
export type Kind = "skill" | "spirit" | "support";
type Place = { group: number; index: number };

/** Where a build is put together: what to browse, and what moves where. */
class Bench {
  /** The Skills and Items tabs show what builds use, or everything the game has. */
  gems = $state<"builds" | "all">("builds");
  items = $state<"builds" | "all" | "loot">("builds");
  kind = $state<Kind>("skill");
  /** The gear slot being filled; empty for any. */
  slot = $state("");
  private wanted = $state<number | null>(null);
  /** Opened for a socket that is still locked in the game, so gems of later levels belong in the list. */
  ahead = $state(false);

  rows = $state.raw<GemSearchRow[]>([]);
  /** Names of the supports each skill takes, by group, for the build as it is now. */
  fits = $state.raw<Record<number, ReadonlySet<string>>>({});
  private fitsFor = "";

  readonly groups = $derived((build.skills?.socketGroups ?? []).filter((g) => g.gems.length && !g.mercenary && g.duplicateOf === undefined && (!g.source || g.gems.length > 1 || !!hub.character?.sockets?.[title(g)])));
  readonly target = $derived(this.groups.find((g) => g.index === this.wanted) ?? this.groups.find((g) => g.isMainSkill) ?? this.groups[0] ?? null);

  isSpirit = (g: SocketGroup) => hub.facts[title(g)]?.kind === "spirit";
  /** Sockets open on a skill: as the game has it, else as a gem of its level is cut. */
  open(g: SocketGroup) {
    const own = hub.character?.sockets?.[title(g)];
    return { count: own ?? cutWith(lead(g).level ?? 1), own: own !== undefined };
  }

  async load() {
    if (!this.rows.length) this.rows = (await engine.gemSearch({ limit: 5000 }).catch(() => ({ gems: [] }))).gems.filter((r) => !r.legacy);
  }
  async fit(g: SocketGroup): Promise<ReadonlySet<string>> {
    const now = `${build.info?.generation}:${build.rev}`;
    if (this.fitsFor !== now) {
      this.fitsFor = now;
      this.fits = {};
    }
    if (this.fits[g.index]) return this.fits[g.index]!;
    const found = new Set((await engine.gemSearch({ groupIndex: g.index, onlySupports: true, validOnly: true, limit: 5000 })).gems.map((r) => r.name));
    if (this.fitsFor === now) this.fits = { ...this.fits, [g.index]: found };
    return found;
  }

  /** What a support would add to the skill of yours it goes into, as a share of that skill's damage, by group. */
  gains = $state.raw<Record<number, ReadonlyMap<string, number>>>({});
  private gainsFor = "";
  private weighing = 0;
  /** Tries these supports on these skills, a few at a time so the build never waits long. A newer list takes over. */
  async weigh(list: { group: number; names: string[] }[]) {
    const seq = ++this.weighing;
    const now = `${build.info?.generation}:${build.rev}`;
    if (this.gainsFor !== now) this.gains = {};
    this.gainsFor = now;
    for (const { group, names } of list) {
      const left = names.filter((n) => hub.facts[n] && !this.gains[group]?.has(n));
      for (let i = 0; i < left.length; i += 8) {
        const part = left.slice(i, i + 8);
        const r = await engine.supportGains(group, part.map((n) => hub.facts[n]!.gemId)).catch(() => null);
        if (seq !== this.weighing) return;
        this.gains = { ...this.gains, [group]: new Map([...(this.gains[group] ?? []), ...part.map((n) => [n, r?.gains[hub.facts[n]!.gemId] ?? 0] as const)]) };
      }
    }
  }

  browse(kind: Kind, group?: number, ahead = false) {
    this.ahead = ahead;
    this.kind = kind;
    if (group !== undefined) this.wanted = group;
    this.gems = "all";
    hub.setAdvanced("skills", false);
  }
  aim(group: number) {
    this.wanted = group;
  }
  browseItems(slot: string) {
    this.slot = slot;
    this.items = "all";
    hub.setAdvanced("items", false);
  }

  add(name: string) {
    const fact = hub.facts[name];
    if (!fact) return Promise.resolve(undefined);
    return hub.edit(`Added ${name}`, async () => {
      const at = (await engine.addSocketGroup()).groupIndex;
      this.wanted = at;
      return engine.addGem(at, fact.gemId);
    });
  }
  take(g: SocketGroup, x: GemInfo) {
    return hub.edit(`Removed ${nameOf(x)}`, () => (x === lead(g) ? engine.removeSocketGroup(g.index) : engine.removeGem(g.index, x.index)));
  }

  /** Puts a support in a skill: in an open socket, or in place of what is there. A gem dragged from another socket leaves it. */
  async put(name: string, to: number, at?: number, from?: Place) {
    const g = this.groups.find((x) => x.index === to);
    const fact = hub.facts[name];
    if (!g || !fact) return;
    const own = inside(g);
    const there = at === undefined ? undefined : own[at];
    if (from?.group === to) {
      const goal = there?.index ?? own.at(-1)!.index;
      if (goal !== from.index) await hub.edit(`Moved ${name}`, () => engine.moveGem(to, from.index, goal));
      return;
    }
    if (own.some((x) => nameOf(x) === name)) return build.say(`${title(g)} already has ${name}.`);
    if (!(await this.fit(g)).has(name)) return build.say(`${name} doesn't work with ${title(g)}.`);
    const kin = this.ladder(name);
    // A skill holds one version of a support, so a better one takes the place of the old.
    const out = own.find((x) => kin.has(nameOf(x))) ?? there;
    if (!out && own.length >= MOST) return build.say(`${title(g)} has all ${MOST} sockets filled. Drop ${name} on the gem it should replace.`);
    const source = from && this.groups.find((x) => x.index === from.group);
    const back = source && out && out === there && (await this.fit(source)).has(nameOf(out)) && !inside(source).some((x) => nameOf(x) === nameOf(out)) ? hub.facts[nameOf(out)] : null;
    await hub.edit(out ? `${name} in place of ${nameOf(out)}` : `Added ${name}`, async () => {
      if (from) await engine.removeGem(from.group, from.index);
      if (back) await engine.addGem(from!.group, back.gemId);
      if (out) await engine.removeGem(to, out.index);
      const skills = await engine.addGem(to, fact.gemId);
      const last = g.gems.length + (out ? 0 : 1);
      return out && out.index !== last ? engine.moveGem(to, last, out.index) : skills;
    });
  }
  private ladder = (name: string) => new Set((hub.facts[name]?.ladder ?? []).map((v) => v.name));

  // --- items to work towards, kept per character

  private kept = $state<Record<string, MustHave[]>>(JSON.parse(localStorage.getItem("pob-redux:hub-goals") ?? "{}"));
  readonly goals = $derived(this.kept[hub.owner ?? ""] ?? []);
  isGoal = (m: { name: string }) => this.goals.some((g) => g.name === m.name);
  setGoal(m: MustHave) {
    const rest = this.goals.filter((g) => g.name !== m.name);
    this.kept = { ...this.kept, [hub.owner ?? ""]: rest.length < this.goals.length ? rest : [...rest, { ...m, by: [] }] };
    localStorage.setItem("pob-redux:hub-goals", JSON.stringify(this.kept));
  }

  /** The spot a skill takes when another is dropped on it, while one of its kind is being moved. */
  spot = (drag: { from: string | null } | null, name: string) => (drag?.from?.startsWith("order:") && this.isSpiritGem(drag.from.slice(6)) === this.isSpiritGem(name) ? `order:${name}` : undefined);
  private isSpiritGem = (name: string) => hub.facts[name]?.kind === "spirit";
  /** Starts moving a skill within the list it is in. Dropped outside, `off` takes it out of the build. */
  dragSkill(e: PointerEvent, name: string, shown: string[], off?: () => void) {
    startItemDrag(e, {
      itemId: -1,
      art: { name, baseName: null, rarity: null, icon: gemArt.urls[name] },
      from: `order:${name}`,
      fits: [],
      ok: (slot) => (slot === "gem:out" ? !!off : slot.startsWith("order:")),
      start: tip.hide,
      drop: (slot) => (slot === "gem:out" ? off?.() : hub.reorder(shown, name, slot.slice(6))),
    });
  }

  /** Starts dragging a gem: one from a list, or one that sits in the build. */
  dragGem(e: PointerEvent, name: string, from?: { group: SocketGroup; gem: GemInfo }) {
    const support = ["support", "lineage"].includes(hub.facts[name]?.kind ?? "");
    const place = from && { group: from.group.index, index: from.gem.index };
    startItemDrag(e, {
      itemId: -1,
      art: { name, baseName: null, rarity: null, icon: gemArt.urls[name] },
      from: place ? `gem:${place.group}:${inside(from!.group).indexOf(from!.gem)}` : null,
      fits: [],
      ok: (slot) => {
        if (slot === "gem:out") return !!from;
        if (!support) return !from && slot.startsWith("gem:");
        const group = Number(slot.split(":")[1]);
        if (!Number.isFinite(group)) return false;
        return group === place?.group || (this.fits[group]?.has(name) ?? true);
      },
      start: () => {
        tip.hide();
        if (support) void (async () => { for (const g of this.groups) await this.fit(g); })().catch(() => {});
      },
      drop: (slot) => {
        if (slot === "gem:out") return void this.take(from!.group, from!.gem);
        if (!support) return void this.add(name);
        const [, group, at] = slot.split(":");
        void this.put(name, Number(group), at === undefined ? undefined : Number(at), place);
      },
    });
  }

  /** Starts dragging an item to a slot of its kind; `off` takes a worn one off when it is dropped outside. */
  dragItem(e: PointerEvent, item: { name: string; base: string | null; rarity: string | null; slot: string }, drop: (slot: string) => void, off?: () => void) {
    startItemDrag(e, {
      itemId: -1,
      art: { name: item.name, baseName: item.base, rarity: item.rarity },
      from: off ? `gear:${item.slot}` : null,
      fits: [],
      ok: (slot) => (slot === "gear:out" ? !!off : slot.startsWith("gear:") && family(slot.slice(5)) === family(item.slot)),
      start: tip.hide,
      drop: (slot) => (slot === "gear:out" ? off?.() : drop(slot.slice(5))),
    });
  }
}
export const bench = new Bench();

if (import.meta.env.DEV) Object.assign((window as unknown as { dev: object }).dev, { bench });
