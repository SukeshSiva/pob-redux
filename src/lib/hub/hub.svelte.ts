import { invoke } from "@tauri-apps/api/core";
import { untrack } from "svelte";
import { innerWidth } from "svelte/reactivity/window";
import { appPaths, communityApi, engine, gggCharacter, listGameBuilds, writeTextFile, type EditHistory, type GemFact } from "$lib/engine.svelte";
import { formatNumber } from "$lib/i18n/format";
import { build } from "$lib/state/build.svelte";
import { chat } from "$lib/state/chat.svelte";
import { confirm } from "$lib/state/confirm.svelte";
import { game } from "$lib/state/game.svelte";
import { AUTHOR_KEY, planner } from "$lib/state/planner.svelte";
import { ggg } from "$lib/state/ggg.svelte";
import { stripPobText } from "$lib/pobtext";
import { PAIR, type ShareHeat } from "$lib/tree/scene";
import type { TreeModel } from "$lib/tree/model";
import { ascendancyAt, nodeLevels, pointsAt, stepped, STEPS, type StepMode } from "./steps";
import { blendSkills, countNodes, heatAt, heatShare, led, nodeShare, type Snapshot } from "./levels";
import { find, fromCommunity, type Found } from "./links";
import { candidates, curate, GUIDES, type Candidate } from "./curate";
import { pairShare } from "./diff";
import { journal } from "./journal.svelte";
import { arranged, dropped } from "./order";
import { aiName, aiOf, aiUnder, behind, nextAi } from "./versions";
import { readShared } from "./share";
import { setups, world } from "./world.svelte";
import type { Character, Gain, HubState, Plan, Reference } from "./types";

const KEY = "pob-redux:hub";
const FRESH = 2 * 60_000;


export const same = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.replaceAll("\\", "/").toLowerCase() === b.replaceAll("\\", "/").toLowerCase();
/** An error in the user's words: the engine's own come with a Lua prefix and a stack trace. */
export function message(e: unknown): string {
  const first = (e instanceof Error ? e.message : String(e)).split("\n")[0]!.replace(/^(Error: |lua: |runtime error: )+/, "").replace(/^\[string "[^"]*"\]:\d+: /, "");
  if (/inflate|not a build code|base64/i.test(first)) return "that isn't a build link or code this app can read.";
  return first;
}
/** The name a character's folder and file have, as the native side makes it. */
const fileName = (name: string) => name.replace(/[<>:"/\\|?*]/g, "-").replace(/^[. ]+|[. ]+$/g, "");

/** What a change is judged by, in the order it is shown. */
export const WATCHED = [
  { stat: "CombinedDPS", label: "Damage", percent: true },
  { stat: "TotalEHP", label: "Toughness", percent: true },
  { stat: "Life", label: "Life", percent: false },
  { stat: "EnergyShield", label: "Energy shield", percent: false },
  { stat: "Mana", label: "Mana", percent: false },
  { stat: "SpiritUnreserved", label: "Free spirit", percent: false },
  { stat: "FireResist", label: "Fire res", percent: false },
  { stat: "ColdResist", label: "Cold res", percent: false },
  { stat: "LightningResist", label: "Lightning res", percent: false },
  { stat: "ChaosResist", label: "Chaos res", percent: false },
  { stat: "EffectiveMovementSpeedMod", label: "Speed", percent: true },
] as const;
export type Numbers = Partial<Record<(typeof WATCHED)[number]["stat"], number>>;
export type Move = { label: string; text: string; good: boolean };

/** What moved between two sets of numbers, in words. */
export function moves(from: Numbers, to: Numbers): Move[] {
  const out: Move[] = [];
  for (const { stat, label, percent } of WATCHED) {
    const [a, b] = [from[stat] ?? 0, to[stat] ?? 0];
    const d = b - a;
    if (percent) {
      if (a <= 0 ? b <= 0 : Math.abs(d / a) < 0.0005) continue;
      const share = a > 0 ? (d / a) * 100 : null;
      out.push({ label, text: share === null ? "new" : `${share > 0 ? "+" : ""}${formatNumber(share, { maximumFractionDigits: Math.abs(share) < 10 ? 1 : 0 })}%`, good: d > 0 });
    } else if (Math.abs(d) >= 0.5) out.push({ label, text: `${d > 0 ? "+" : ""}${formatNumber(d, { maximumFractionDigits: 0 })}`, good: d > 0 });
  }
  return out;
}

export type Change = { id: number; what: string; moves: Move[] };

class Hub {
  state = $state.raw<HubState | null>(null);
  plans = $state.raw<Plan[]>([]);
  builds = $state("");
  /** What is being worked on now, in words; null when idle. */
  busy = $state<string | null>(null);
  problems = $state<string[]>([]);

  /** The watchlist shows on the Skill tree, Skills and Items tabs. */
  watch = $state(true);
  /** The My build column is open. */
  mine = $state(true);
  /** The In game now column is open. Where the window has no room for three, it and My build take turns. */
  private live = $state(true);
  private readonly wide = $derived((innerWidth.current ?? 1920) >= 1400);
  readonly liveOpen = $derived(this.live && (this.wide || !this.mine));
  /** Views showing PoB's own full screen in place of the simple one. */
  advanced = $state<Record<string, boolean>>({});
  /** How the tree shows the watchlist: lines by popularity against yours, or PoB's tree with "3/4" on each passive. */
  look = $state<"heat" | "counts" | "pair">("heat");
  /** The two builds of the side by side view: an id of `onTree`, or 0 for the open build. */
  pair = $state.raw<[number, number]>([0, 0]);
  /** Your stars decide how much a build counts; off, every build counts the same. */
  stars = $state(true);
  /** The character level the watchlist is read at; null shows each build as it ends up. */
  level = $state<number | null>(null);
  /** How the levels to pick from are split. */
  steps = $state<StepMode>("acts");
  /** Marks on the tree over the overlay: the passives of the open build, and the ones the app would take next. */
  markMine = $state(false);
  markNext = $state(false);
  /** Your own passives on the tree: as the game draws them, or left out so only the bare tree shows. */
  hideMine = $state(false);
  /** The tree as the game ships it, for a look without builds, marks or your own passives. Not kept: the next start shows everything again. */
  bare = $state(false);
  /** The rows of builds on the watchlist bar are folded away. */
  folded = $state(false);
  setFolded(on: boolean) {
    this.folded = on;
    this.keep();
  }
  model = $state.raw<TreeModel | null>(null);

  facts = $state.raw<Record<string, GemFact>>({});
  now = $state.raw<Numbers>({});
  changes = $state.raw<Change[]>([]);
  history = $state.raw<EditHistory>({ undo: 0, redo: 0, undoLabel: null, redoLabel: null });
  top = $state.raw<Candidate[] | null>(null);

  /** Sources the user took from the app's picks, not found themselves. */
  private suggested = $state.raw<string[] | null>(null);
  /** A world list or a pick the app suggested, and not a build the user brought. */
  byApp = (r: { id: number; source: string }) => r.id < 0 || !!this.suggested?.includes(r.source);
  /** Whose a build is: one you added, one of the app's own lists, or a top pick you took. */
  whose = (r: { id: number; source: string }): "yours" | "app" | "pick" => (r.id < 0 ? "app" : this.byApp(r) ? "pick" : "yours");
  /** Names for a hover text, the user's own first. */
  names(refs: { label: string; ref: { id: number; source: string } }[]) {
    const part = (title: string, whose: string) => {
      const list = refs.filter((r) => this.whose(r.ref) === whose).map((r) => `  ${r.label}`);
      return list.length ? [title, ...list] : [];
    };
    return [...part("Yours", "yours"), ...part("From the app", "app"), ...part(this.pickTitle, "pick")].join("\n");
  }

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      if (typeof saved.watch === "boolean") this.watch = saved.watch;
      if (typeof saved.mine === "boolean") this.mine = saved.mine;
      if (typeof saved.live === "boolean") this.live = saved.live;
      if (saved.advanced && typeof saved.advanced === "object") this.advanced = saved.advanced;
      if (saved.steps in STEPS) this.steps = saved.steps;
      this.markMine = saved.markMine === true;
      this.markNext = saved.markNext === true;
      this.hideMine = saved.hideMine === true;
      this.folded = saved.folded === true;
      this.atMine = saved.atMine === true;
      if (typeof saved.level === "number") this.level = this.stone(saved.level);
      if (saved.look === "counts" || saved.look === "pair") this.look = saved.look;
      if (Array.isArray(saved.pair) && saved.pair.length === 2) this.pair = saved.pair;
      if (Array.isArray(saved.suggested)) this.suggested = saved.suggested;
      if (typeof saved.stars === "boolean") this.stars = saved.stars;
    } catch {}
  }

  private keep() {
    localStorage.setItem(KEY, JSON.stringify({ watch: this.watch, mine: this.mine, live: this.live, advanced: this.advanced, level: this.level, atMine: this.atMine, steps: this.steps, markMine: this.markMine, markNext: this.markNext, hideMine: this.hideMine, folded: this.folded, look: this.look, pair: this.pair, stars: this.stars, suggested: this.suggested }));
  }
  setWatch(on: boolean) {
    this.watch = on;
    this.keep();
  }
  setMine(on: boolean) {
    this.mine = on;
    this.keep();
  }
  setLive(on: boolean) {
    this.live = on;
    if (on && !this.wide) this.mine = false;
    this.keep();
  }
  setAdvanced(view: string, on: boolean) {
    this.advanced = { ...this.advanced, [view]: on };
    this.keep();
  }
  setStars(on: boolean) {
    this.stars = on;
    this.keep();
  }
  setLook(look: "heat" | "counts" | "pair") {
    this.look = look;
    this.keep();
  }
  setPair(at: 0 | 1, id: number) {
    const [a, b] = this.pairOf;
    // Picking the one on the other side swaps the two.
    this.pair = at === 0 ? [id, id === b ? a : b] : [id === a ? b : a, id];
    this.keep();
  }
  private stone(level: number) {
    const { stones } = STEPS[this.steps];
    return (stones.find((s) => s.level !== null && s.level >= level) ?? stones.at(-1)!).level;
  }
  /** Another way of splitting keeps the closest point of the game. */
  setSteps(steps: StepMode) {
    this.steps = steps;
    if (this.level !== null && !this.atMine) this.level = this.stone(this.level);
    this.keep();
  }
  setNext(on: boolean) {
    this.markNext = on;
    this.keep();
  }
  /** How your own tree shows: as it is, in white over faded builds, or not at all. */
  readonly myTree = $derived(this.hideMine ? "hide" : this.markMine ? "mark" : "show");
  setMyTree(how: "show" | "mark" | "hide") {
    this.hideMine = how === "hide";
    this.markMine = how === "mark";
    this.keep();
  }
  private step(r: Reference, level = this.level): Snapshot {
    const tree = this.model?.version === r.treeVersion ? this.model : null;
    const snap = stepped(r, level, { nodes: tree?.nodes ?? null, gemLevel: (name) => this.facts[name]?.level });
    return { ...snap, skills: led(snap.skills, this.isSupport) };
  }
  private isSupport = (name: string) => ["support", "lineage"].includes(this.facts[name]?.kind ?? "");
  /** One name for every level of a support, so Rage II and Rage III count as the same choice. */
  kin = (name: string) => {
    const own = this.facts[name]?.ladder ?? [];
    const plain = own.filter((v) => !v.lineage);
    return plain.some((v) => v.name === name) ? plain[0]!.name : name;
  };
  /** The level of the open build, followed as it changes. */
  atMine = $state(false);
  followMine(level: number) {
    this.atMine = true;
    this.level = level;
    this.keep();
  }
  setLevel(level: number | null) {
    this.atMine = false;
    this.level = level;
    this.keep();
  }

  readonly refs = $derived<Reference[]>(this.state?.refs ?? []);
  readonly yours = $derived(this.refs.filter((r) => !this.byApp(r)));
  readonly picked = $derived(this.refs.filter((r) => this.byApp(r)));
  /** The world lists that are ticked and read, leaving out guides that are ticked on your own list. */
  private readonly worldOn = $derived.by(() => {
    const page = (source: string) => source.split("#")[0]!.replace(/^community:/, "");
    const own = new Set(this.refs.filter((r) => r.on).map((r) => page(r.source)));
    let id = 0;
    return world.styles.filter((s) => world.isOn(s.key)).map((style) => {
      const guides = world.guides(style).filter((g) => !own.has(page(g.guide.id)));
      return { style, builds: guides.map((g) => ({ ...g.ref, id: --id * 100, on: true, rank: 1, modified: g.at })) };
    });
  });
  /** Builds with gear to compare: yours, and the most trusted one of each world list. */
  readonly on = $derived<Reference[]>([...this.refs.filter((r) => r.on), ...this.worldOn.flatMap((w) => w.builds.slice(0, 1))]);
  readonly character = $derived<Character | null>(this.state?.character ?? null);
  /** Every ticked build and every guide of the ticked world lists, to see what they all wear. */
  readonly gearOf = $derived<Reference[]>([...this.refs.filter((r) => r.on).map((r) => (this.stars ? r : { ...r, rank: 1 })), ...this.worldOn.flatMap((w) => w.builds)]);
  /** Each ticked build at the chosen level. A guide counts once, however many versions it lists. */
  readonly shown = $derived<{ id: number; label: string; ref: Reference; snap: Snapshot; rank: number }[]>([
    ...this.refs.filter((r) => r.on).map((r) => ({ id: r.id, label: r.label, ref: r, snap: this.step(r), rank: this.stars ? r.rank : 1 })),
    ...this.worldOn.flatMap((w) =>
      w.builds.flatMap((r) => (this.level === null ? setups(r, this.gearOf.length === 1) : [this.step(r)]).map((snap, i) => ({ id: r.id - i, label: snap.name === r.label ? r.label : `${r.label} (${snap.name.split(" - ")[0]})`, ref: r, snap, rank: 1 }))),
    ),
  ]);
  /** What the ticked builds do at a level, whichever level the tabs show. */
  atLevel(level: number) {
    const builds = this.watch ? this.gearOf.map((r) => ({ id: r.id, ref: r, snap: this.step(r, level), rank: r.rank })) : [];
    const onTree = builds.filter((b) => b.ref.treeVersion === build.tree?.treeVersion && b.snap.nodes.length);
    return {
      builds,
      weight: builds.reduce((n, b) => n + b.rank, 0),
      skills: blendSkills(builds.map((b) => ({ id: b.id, skills: b.snap.skills, rank: b.rank })), this.kin),
      shares: nodeShare(onTree.map((b) => ({ nodes: b.snap.nodes, rank: b.rank }))),
    };
  }
  /** Every gem in the open build, by name. */
  readonly myGems = $derived(new Set((build.skills?.socketGroups ?? []).flatMap((g) => g.gems.map((x) => x.nameSpec ?? x.name ?? ""))));
  readonly skills = $derived(blendSkills(this.shown.map((s) => ({ id: s.id, skills: s.snap.skills, rank: s.rank })), this.kin));
  /** The shown builds that use a support, whichever skill it sits in. */
  private readonly supportUse = $derived.by(() => {
    const out = new Map<string, Set<number>>();
    for (const s of this.shown) for (const k of s.snap.skills) for (const l of k.links) out.set(this.kin(l), (out.get(this.kin(l)) ?? new Set()).add(s.id));
    return out;
  });
  usersOf = (support: string): ReadonlySet<number> => this.supportUse.get(this.kin(support)) ?? new Set();
  /** Who can speak for a support in a skill: the builds that run that skill, or every one of them while fewer than two do. */
  voters(skill: string) {
    const runs = this.skills.find((s) => s.name === skill);
    const own = (runs?.by.length ?? 0) > 1;
    const of = this.watch ? this.shown.filter((s) => !own || runs!.by.includes(s.id)) : [];
    const links = new Map((own ? runs!.links : []).map((l) => [this.kin(l.name), new Set(l.by)]));
    const none: ReadonlySet<number> = new Set();
    const users = (support: string): ReadonlySet<number> => (own ? (links.get(this.kin(support)) ?? none) : this.usersOf(support));
    return { of, own, who: own ? `builds that run ${skill}` : "builds you watch", users };
  }
  /** Ids of the supports those builds use, at any of their levels; undefined with nothing to go by. */
  trusted(skill: string) {
    const { of, users } = this.voters(skill);
    const ids = Object.entries(this.facts).filter(([name, f]) => f.kind === "support" && users(name).size).map(([, f]) => f.gemId);
    return of.length && ids.length ? ids : undefined;
  }
  /** Node ids mean something else on another patch's tree. */
  readonly onTree = $derived(this.shown.filter((s) => s.ref.treeVersion === build.tree?.treeVersion && s.snap.nodes.length));
  readonly nodeCounts = $derived(countNodes(this.onTree.map((s) => s.snap)));
  /** Passives fewer builds take than this share (0 to 1) stay grey on the overlay. */
  minShare = $state(0);
  private readonly weighed = $derived(this.onTree.map((s) => ({ nodes: s.snap.nodes, rank: s.rank })));
  /** The colour value of each passive; null when there are not two builds to compare. */
  readonly shares = $derived(this.watch && this.onTree.length > 1 ? heatShare(this.weighed) : null);
  readonly nodeShares = $derived(nodeShare(this.weighed));
  /** A gem's part of the shown builds, by stars, and its colour. */
  readonly weight = $derived(this.shown.reduce((n, s) => n + s.rank, 0));
  heatOf = (weight: number) => heatAt(weight / Math.max(1, this.weight), this.shown.map((s) => s.rank));
  /** The same among only the builds in `of`, for what they put in one skill. */
  heatIn = (weight: number, of: number[]) => {
    const ranks = this.shown.filter((s) => of.includes(s.id)).map((s) => s.rank);
    return heatAt(weight / Math.max(1, ranks.reduce((a, b) => a + b, 0)), ranks);
  };
  private readonly floor = $derived(this.minShare > 0 ? heatAt(this.minShare, this.onTree.map((s) => s.rank)) - 1e-6 : 0);
  /** What can stand in the side by side view: the open build, and every ticked one with passives on this tree. */
  readonly pairs = $derived([{ id: 0, label: "My build", nodes: build.tree?.allocatedNodes ?? [] }, ...this.onTree.map((s) => ({ id: s.id, label: s.label, nodes: s.snap.nodes }))]);
  /** The chosen two, or the first two there are when one of them is no longer ticked. */
  readonly pairOf = $derived.by((): [number, number] => {
    const ids = this.pairs.map((p) => p.id);
    const a = ids.includes(this.pair[0]) ? this.pair[0] : ids[0]!;
    const b = this.pair[1] !== a && ids.includes(this.pair[1]) ? this.pair[1] : (ids.find((id) => id !== a) ?? a);
    return [a, b];
  });
  private readonly paired = $derived(this.watch && !this.bare && this.look === "pair" && this.pairs.length > 1);
  private readonly pairHeat = $derived.by<ShareHeat | null>(() => {
    if (!this.paired) return null;
    const [a, b] = this.pairOf.map((id) => this.pairs.find((p) => p.id === id)!);
    return { share: pairShare(a!, b!), ramp: PAIR };
  });
  readonly heat = $derived<ShareHeat | null>(this.pairHeat ? this.pairHeat : this.shares && !this.bare && this.look === "heat" ? { share: this.minShare > 0 ? new Map([...this.shares].filter(([, t]) => t >= this.floor)) : this.shares } : null);
  /** How many of the shown builds take each passive, for the counts view. */
  readonly counts = $derived(this.shares && !this.bare && this.look === "counts" ? { total: this.onTree.length, taken: new Map([...this.nodeCounts].filter(([id]) => this.nodeShares.get(id)! >= this.minShare - 1e-6)) } : null);
  /** One ticked build shows as itself: what it takes and you do not, and the other way round. */
  readonly single = $derived(this.watch && !this.bare && !this.paired && this.onTree.length === 1 ? new Set(this.onTree[0]!.snap.nodes) : null);

  /** PoB calls a class without an ascendancy "None". */
  readonly ascendancy = $derived([build.info?.ascendClassName, this.character?.ascendancy].find((a) => a && a !== "None") ?? null);
  /** Points the open build can still spend at its own level; below zero when it spends more than that level gives. */
  readonly spare = $derived.by(() => {
    const [pts, level] = [build.info?.points, build.info?.level];
    if (!pts || !level) return null;
    const extra = pts.max - pointsAt(100);
    return { main: pointsAt(level) + extra - pts.used, ascendancy: Math.max(0, Math.min(pts.ascMax, ascendancyAt(level)) - pts.ascUsed) };
  });
  readonly pickTitle = $derived(`Top picks for ${this.ascendancy ?? "your class"}`);
  readonly owner = $derived(this.character ? fileName(this.character.name) : null);
  /** The character's projects, by folder name; each holds the versions of one idea. */
  projects = $state.raw<string[]>([]);
  /** The project last worked in, for while the character itself is open. */
  private lastProject = $state<string | null>(null);
  readonly project = $derived.by(() => {
    const at = this.plan ? this.plan.project : this.lastProject;
    return at && this.projects.includes(at) ? at : null;
  });
  versions = (project: string | null) => this.myPlans.filter((p) => p.project === project);
  readonly myPlans = $derived(this.plans.filter((p) => (p.owner === null || p.owner === this.owner) && !(aiOf(p.name) && behind(p, this.plans))));
  readonly file = $derived(build.info?.file ?? null);
  readonly inGame = $derived(!!this.owner && same(this.file, `${this.builds}/My character/${this.owner}.xml`));
  readonly plan = $derived(this.plans.find((p) => same(p.path, this.file)) ?? null);
  readonly enhanced = $derived(!!this.plan && !!aiOf(this.plan.name) && !!behind(this.plan, this.plans));
  /** Your own version behind the open one, and the AI versions made from it. */
  readonly base = $derived(this.plan && this.enhanced ? behind(this.plan, this.plans) : this.plan);
  aisOf = (b: Plan) => aiUnder(b, this.plans);
  readonly ais = $derived(this.base ? this.aisOf(this.base) : []);
  nextAiName = (b: Plan) => aiName(b.name, nextAi(b, this.plans));
  /** What a plan is called where its own version is named beside it. */
  titleOf = (p: Plan) => (aiOf(p.name) && behind(p, this.plans) ? `AI version ${aiOf(p.name)!.n}` : p.name);
  /** The same with the version it belongs to. */
  fullName = (p: Plan) => {
    const own = aiOf(p.name) && behind(p, this.plans);
    return own ? `${own.name}, AI version ${aiOf(p.name)!.n}` : p.name;
  };
  /** Files a build of its own under another as an AI version. */
  async putUnder(p: Plan, base: Plan) {
    await this.work("Moving", async () => {
      await this.moved(p, await this.call<{ path: string }>("rename_plan", { path: p.path, name: this.nextAiName(base) }));
      await this.reloadPlans();
    });
  }

  call<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
    return invoke<T>("plugin_call", { plugin: "build-blend", command, args: { builds: this.builds, ...args } });
  }

  private take(next: HubState) {
    const owner = this.owner;
    const was = this.state?.character;
    // A reading that set off before the last click knows nothing of it, so what was clicked here always stands.
    this.state = { ...next, refs: next.refs.map((r) => ({ ...r, ...this.ticked.get(r.id) })) };
    if (next.character && (next.character.name !== was?.name || next.character.syncedAt !== was.syncedAt)) void this.readHistory();
    if (owner !== null && owner !== this.owner) {
      this.projects = [];
      this.lastProject = null;
      void this.reloadPlans().catch(() => {});
    }
    if (next.problems?.length) this.problems = [...this.problems, ...next.problems];
  }

  private async readHistory() {
    journal.past = await this.call<typeof journal.past>("history").catch(() => []);
  }

  /** Runs one piece of work at a time and says what it is; a failure lands in `problems`. */
  async work<T>(what: string, fn: () => Promise<T>): Promise<T | undefined> {
    if (this.busy) return undefined;
    this.busy = what;
    this.problems = [];
    try {
      return await fn();
    } catch (e) {
      this.problems = [...this.problems, message(e)];
      return undefined;
    } finally {
      this.busy = null;
    }
  }

  private started = false;
  /** Called once by the main window. */
  start() {
    if (this.started) return;
    this.started = true;
    $effect.root(() => {
      $effect(() => {
        if (!build.loaded || !game.current) return;
        const g = game.current;
        untrack(() => void this.open(g));
      });
      $effect(() => {
        const key = build.loaded ? `${build.info?.generation}:${build.rev}` : null;
        if (key) untrack(() => void this.measure());
      });
      // Whatever changes the build the game shows, or its name, goes to the game's copy.
      $effect(() => {
        void [build.info?.generation, build.rev, this.plan?.path, this.model];
        if (this.inPlanner) untrack(() => this.keepGame());
      });
      $effect(() => {
        if (ggg.account && this.character) untrack(() => void this.autoSync());
      });
      $effect(() => {
        const at = this.plan?.project;
        if (at !== undefined) untrack(() => (this.lastProject = at));
      });
      $effect(() => {
        if (!this.ready || !this.owner || this.busy) return;
        const key = `${this.owner}/${this.project ?? ""}`;
        const ticks = { refs: this.refs.filter((r) => r.on).map((r) => r.id), world: world.on };
        untrack(() => this.followProject(key, ticks));
      });
      $effect(() => {
        const look = () => void this.autoSync();
        const timer = setInterval(look, 30_000);
        // Coming back from the game is when there is something new to see.
        window.addEventListener("focus", look);
        return () => {
          clearInterval(timer);
          window.removeEventListener("focus", look);
        };
      });
    });
  }

  /** The plans and the watchlist are both read, so what is ticked belongs to a project. */
  private ready = $state(false);
  private ticksOf = "";
  /** Every project keeps its own ticks: they come back with it, whichever of its builds is open. A new one starts with those of the last. */
  private followProject(key: string, ticks: { refs: number[]; world: string[] }) {
    const store = `${KEY}-ticks`;
    let all: Record<string, { refs: number[]; world: string[] }> = {};
    try {
      all = JSON.parse(localStorage.getItem(store) ?? "{}");
    } catch {}
    const known = all[key];
    if (key !== this.ticksOf) {
      this.ticksOf = key;
      if (known) {
        const on = new Set(known.refs);
        this.all(true, this.refs.filter((r) => on.has(r.id)));
        this.all(false, this.refs.filter((r) => !on.has(r.id)));
        if (known.world.join() !== world.on.join()) {
          world.set(known.world);
          void this.loadWorld();
        }
        return;
      }
    }
    localStorage.setItem(store, JSON.stringify({ ...all, [key]: ticks }));
  }
  private moveTicks(from: string, to: string | null) {
    const store = `${KEY}-ticks`;
    try {
      const { [`${this.owner}/${from}`]: ticks, ...rest } = JSON.parse(localStorage.getItem(store) ?? "{}");
      localStorage.setItem(store, JSON.stringify(to && ticks ? { ...rest, [`${this.owner}/${to}`]: ticks } : rest));
    } catch {}
  }

  private opened = "";
  private async open(g: string) {
    if (this.opened === g) return;
    this.opened = g;
    this.ready = false;
    this.ticked.clear();
    this.unsaved.clear();
    this.state = null;
    this.top = null;
    this.topFor = undefined;
    try {
      this.builds = (await appPaths()).builds_dir;
      this.take(await this.call<HubState>("state"));
      await this.reloadPlans();
      this.facts = (await engine.gemFacts()).gems;
      this.take(await this.call<HubState>("scan"));
      // Nothing open yet: start on the character instead of an empty build.
      if (!build.info?.file && !build.info?.unsaved && this.character) await this.openCharacter();
      if (this.suggested === null) {
        // Picks taken before the app kept track: only those came as a community build or as a guide's bare address.
        this.suggested = this.refs.filter((r) => r.source.startsWith("community:") || GUIDES.some((g) => g.url === r.source)).map((r) => r.source);
        this.keep();
      }
      this.ready = true;
      void this.fillStages();
    } catch (e) {
      this.problems = [message(e)];
    }
  }

  /** Builds added before the app kept a guide's parts have none to show by level, so they are read once more. */
  private async fillStages() {
    const key = `${KEY}-stages`;
    const done = new Set<string>(JSON.parse(localStorage.getItem(key) ?? "[]"));
    const old = this.refs.filter((r) => !r.stages.length && /mobalytics|maxroll/.test(r.source) && !done.has(r.source));
    for (const r of old) {
      if (this.busy) return;
      await this.refresh([r]);
      localStorage.setItem(key, JSON.stringify([...done.add(r.source)]));
    }
  }

  async reloadPlans() {
    [this.plans, this.projects] = await Promise.all([this.call<Plan[]>("plans"), this.owner ? this.call<string[]>("projects", { owner: this.owner }) : []]);
  }

  // --- numbers that follow every edit

  private last: { generation: number; numbers: Numbers; nodes: Set<number>; gems: string; gear: string } | null = null;
  private seq = 0;
  private label: string | null = null;

  private async measure() {
    const seq = ++this.seq;
    const [stats, items] = await Promise.all([engine.getOverviewStats(WATCHED.map((w) => w.stat).filter((s) => s !== "SpiritUnreserved")), engine.listSlots()]).catch(() => [null, null] as const);
    const summary = await engine.buildSummary().catch(() => null);
    if (seq !== this.seq || !stats || !build.info) return;
    const minion = (stats.stats as Record<string, unknown>)["Minion.CombinedDPS"];
    const numbers = { ...(stats.stats as Numbers), SpiritUnreserved: summary?.spiritUnreserved ?? 0 };
    if (!numbers.CombinedDPS && typeof minion === "number") numbers.CombinedDPS = minion;
    const nodes = new Set(build.tree?.allocatedNodes ?? []);
    const gems = JSON.stringify((build.skills?.socketGroups ?? []).map((g) => [g.enabled, g.gems.map((x) => [x.nameSpec, x.level, x.quality, x.enabled])]));
    const gear = JSON.stringify((items?.slots ?? []).map((s) => s.itemId));
    this.weighSkills(`${build.info.generation}:${gems}:${gear}:${Math.round(numbers.CombinedDPS ?? 0)}`);
    const before = this.last;
    const what = this.label;
    this.label = null;
    this.now = numbers;
    this.last = { generation: build.info.generation, numbers, nodes, gems, gear };
    if (!before || before.generation !== build.info.generation) {
      this.changes = [];
      this.history = await engine.historyMark().catch(() => this.history);
      return;
    }
    const taken = [...nodes].filter((n) => !before.nodes.has(n)).length;
    const freed = [...before.nodes].filter((n) => !nodes.has(n)).length;
    const guess = taken || freed ? [taken ? `Took ${taken} passive${taken > 1 ? "s" : ""}` : "", freed ? `Freed ${freed} passive${freed > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ") : gems !== before.gems ? "Changed gems" : gear !== before.gear ? "Changed gear" : null;
    const moved = moves(before.numbers, numbers);
    if (!what && !guess && !moved.length) return;
    this.history = await engine.historyMark(what ?? guess ?? "Changed settings").catch(() => this.history);
    if (seq !== this.seq) return;
    this.changes = [{ id: seq, what: what ?? guess ?? "Changed settings", moves: moved }, ...this.changes].slice(0, 12);
  }

  /** An edit of the open build that shows up in the list of changes under its own name. */
  async edit<T>(what: string, fn: () => Promise<T>): Promise<T | undefined> {
    this.label = what;
    const done = await build.run(fn);
    if (done === undefined) this.label = null;
    return done;
  }

  undo() {
    const what = this.history.undoLabel;
    return what === null ? Promise.resolve(undefined) : this.edit(`Undid: ${what.replace(/^(Undid|Redid): /, "")}`, () => engine.historyUndo());
  }
  redo() {
    const what = this.history.redoLabel;
    return what === null ? Promise.resolve(undefined) : this.edit(`Redid: ${what.replace(/^(Undid|Redid): /, "")}`, () => engine.historyRedo());
  }

  // --- the one file the game shows

  /** By character: the file in the game's Build Planner, and the build that is in it. */
  private games = $state<Record<string, { target: string; plan: string }>>(JSON.parse(localStorage.getItem(`${KEY}-game`) ?? "{}"));
  private readonly game = $derived(this.owner ? (this.games[this.owner] ?? null) : null);
  /** The open build is the one the game shows, so every change goes there. */
  readonly inPlanner = $derived(!!this.plan && same(this.game?.plan, this.plan.path));
  /** Another build of this character is the one in the game now. */
  readonly planned = $derived(this.game ? (this.plans.find((p) => same(p.path, this.game!.plan)) ?? null) : null);
  private setGame(target: string, plan: string) {
    this.games = { ...this.games, [this.owner!]: { target, plan } };
    localStorage.setItem(`${KEY}-game`, JSON.stringify(this.games));
  }

  /** The level each passive is for: what the character has first, then outwards from it, a point at a time. */
  guide(): [number, number][] {
    const [ids, nodes] = [build.tree?.allocatedNodes ?? [], this.model?.version === build.tree?.treeVersion ? this.model?.nodes : null];
    if (!nodes) return [];
    return nodeLevels(ids, nodes, new Set(this.character?.nodes ?? []), build.info?.level ?? 100);
  }
  private async writeGame(target: string, force = false) {
    const plan = this.plan!;
    const r = await build.run(() => engine.exportGameBuild({ mode: "current", levels: true, guide: this.guide(), name: [plan.project, this.fullName(plan)].filter(Boolean).join(" - "), author: localStorage.getItem(AUTHOR_KEY) || undefined }), { sync: false, user: false });
    if (!r?.files[0]) throw new Error(build.error ?? "the build could not be written");
    if (!force && r.files[0].json === this.sent) return;
    await writeTextFile(target, r.files[0].json);
    this.sent = r.files[0].json;
    this.sentAt = Date.now();
  }
  private sent = "";
  /** When the game's copy was last written since the app started. */
  sentAt = $state<number | null>(null);
  /** Puts the open build in the character's one file in the game, in place of the build that was there. */
  sendToGame() {
    return this.work("Syncing to the game", async () => {
      const [plan, owner] = [this.plan, this.owner];
      if (!plan || !owner) throw new Error("make a build from your character first.");
      let target = this.game?.target;
      if (!target) {
        const { dir, builds } = await listGameBuilds();
        const taken = new Set(builds.map((b) => b.path.replace(/^.*[\\/]/, "").toLowerCase()));
        let name = `${owner}.build`;
        for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${owner} (${n}).build`;
        target = `${dir}/${name}`;
      }
      await this.writeGame(target, true);
      // Before, each plan had a file of its own that only followed a save.
      planner.setLink(plan.path, null);
      this.setGame(target, plan.path);
      build.say(`${this.fullName(plan)} is in the game's Build Planner as ${target.replace(/^.*[\\/]/, "")}. Every change you make goes there too.`);
    });
  }
  private gameTimer: ReturnType<typeof setTimeout> | undefined;
  private keepGame() {
    clearTimeout(this.gameTimer);
    if (!this.inPlanner) return;
    const path = this.plan!.path;
    this.gameTimer = setTimeout(() => {
      if (!this.inPlanner || !same(this.plan?.path, path)) return;
      if (build.busy > 0) return this.keepGame();
      this.writeGame(this.game!.target).catch((e: unknown) => (this.problems = [`The game's copy could not be updated: ${message(e)}`]));
    }, 1200);
  }

  /** The skills damage can be measured on. */
  readonly attacks = $derived(
    (build.skills?.socketGroups ?? [])
      .filter((g) => g.enabled && !g.mercenary && g.duplicateOf === undefined && g.gems.some((x) => !x.support && x.enabled && this.facts[x.nameSpec ?? ""]?.kind !== "spirit"))
      .map((g) => ({ index: g.index, main: g.isMainSkill, name: g.gems.find((x) => !x.support)?.nameSpec ?? g.displayLabel ?? `Skill ${g.index}` })),
  );
  /** What each skill deals when damage is measured on it, by group. Filled a moment after the damage changes, be it by gems, gear, passives or who you fight. */
  power = $state.raw<Record<number, number>>({});
  private powerFor = "";
  private powerTimer: ReturnType<typeof setTimeout> | undefined;
  private weighSkills(key: string) {
    if (key === this.powerFor) return;
    this.powerFor = key;
    clearTimeout(this.powerTimer);
    this.powerTimer = setTimeout(async () => {
      const r = await engine.skillDamage().catch(() => null);
      if (key !== this.powerFor) return;
      if (r) this.power = Object.fromEntries(r.damage.map((d) => [d.index, d.damage]));
      else this.powerFor = "";
    }, 700);
  }
  /** The skill the numbers are about, and the one that hits hardest. */
  readonly measured = $derived.by(() => {
    const own = this.attacks.map((a) => ({ ...a, damage: this.power[a.index] ?? 0 }));
    const main = own.find((a) => a.main) ?? null;
    const top = own.reduce<(typeof own)[number] | null>((x, a) => (a.damage > (x?.damage ?? 0) ? a : x), null);
    // Two skills close to each other is a choice; one several times the other is a leftover.
    return { main, top, wrong: !!top && !!main && top.index !== main.index && top.damage > main.damage * 2 };
  });
  /** Your own order of skills and spirit gems, kept per character and the same wherever they are listed. */
  private orders = $state.raw<Record<string, string[]>>(JSON.parse(localStorage.getItem(`${KEY}-order`) ?? "{}"));
  readonly order = $derived(this.orders[this.owner ?? ""] ?? []);
  inOrder = <T>(list: T[], name: (x: T) => string) => arranged(list, name, this.order);
  reorder(shown: string[], name: string, onto: string) {
    this.orders = { ...this.orders, [this.owner ?? ""]: dropped(shown, this.order, name, onto) };
    localStorage.setItem(`${KEY}-order`, JSON.stringify(this.orders));
  }

  setMain = (index: number) => this.edit(`Damage measured on ${this.attacks.find((a) => a.index === index)?.name ?? "another skill"}`, () => engine.setMainSkill(index));
  /** Tries every skill as the main one and keeps the one that hits hardest. */
  strongest() {
    return this.edit("Damage measured on your strongest skill", async () => {
      const { damage } = await engine.skillDamage();
      const best = damage.filter((d) => this.attacks.some((a) => a.index === d.index)).sort((a, b) => b.damage - a.damage)[0];
      return best?.damage ? engine.setMainSkill(best.index) : engine.getSkills();
    });
  }

  // --- watchlist

  private async add(found: Found, label: string) {
    const { name: _name, id: _id, ...main } = found.main;
    this.take(await this.call<HubState>("add", { ...main, source: found.source, label, stages: found.stages }));
    // Planner builds are read in the open build's place, so the app has to catch up with it being put back.
    if (main.planner || main.maxroll || found.stages.length || String(main.path ?? "").endsWith(".build")) await build.run(async () => true, { user: false });
  }

  addText(raw: string) {
    return this.work("Adding builds", async () => {
      const whole = raw.trim();
      const shared = readShared(whole);
      if (shared) return this.addShared(shared);
      const lines = whole.startsWith("<") ? [whole] : whole.split(/\s+/).filter(Boolean);
      if (!lines.length) throw new Error("Copy a build link or code first, then press Paste.");
      const failed: string[] = [];
      for (const line of lines) {
        try {
          const found = await find(line);
          await this.add(found, found.label || `Build ${this.refs.length + 1}`);
        } catch (e) {
          failed.push(line);
          this.problems = [...this.problems, `${line.slice(0, 60)}: ${message(e)}`];
        }
      }
      return failed;
    });
  }

  /** Adds the builds of a shared watchlist that are not on this one yet, with the names and stars they came with. */
  private async addShared(list: { source: string; label: string; rank: number }[]): Promise<string[]> {
    const fresh = list.filter((s) => !this.refs.some((r) => r.source === s.source));
    for (const [i, s] of fresh.entries()) {
      this.busy = `Adding build ${i + 1} of ${fresh.length}`;
      try {
        const found = s.source.startsWith("community:") ? await fromCommunity(await communityApi.detail(s.source.slice(10), true)) : await find(s.source);
        await this.add({ ...found, source: s.source }, s.label || found.label || `Build ${this.refs.length + 1}`);
        const added = this.refs.find((r) => r.source === s.source);
        if (added && s.rank > 1) this.rate(added.id, s.rank);
      } catch (e) {
        this.problems = [...this.problems, `${s.label || s.source}: ${message(e)}`];
      }
    }
    build.say(fresh.length ? `${fresh.length} of ${list.length} builds in that list were new.` : "You already have every build in that list.");
    return [];
  }

  addFiles(paths: string[]) {
    return this.work("Adding builds", async () => {
      for (const path of paths) {
        const name = path.replace(/^.*[\\/]/, "");
        if (!/\.(xml|build)$/i.test(name)) this.problems = [...this.problems, `${name}: choose an .xml or .build file.`];
        else await this.add({ label: name, source: path, main: { name, path }, stages: [] }, name.replace(/\.[^.]+$/, ""));
      }
    });
  }

  /** Reads linked builds again, for guides their author has changed. Your own name for a build stays. */
  refresh(list: Reference[]) {
    return this.work("Getting updates", async () => {
      let done = 0;
      let moved = 0;
      for (const r of list.filter((x) => /^(https?:\/\/|community:)/.test(x.source))) {
        try {
          if (r.source.startsWith("community:")) {
            await this.add(await fromCommunity(await communityApi.detail(r.source.slice(10), true)), r.label);
          } else await this.add(await find(r.source), r.label);
          done++;
          const now = this.refs.find((x) => x.id === r.id) ?? this.refs.find((x) => x.source === r.source);
          if (now && journal.read(r, now)) moved++;
        } catch (e) {
          this.problems = [...this.problems, `${r.label}: ${message(e)}`];
        }
      }
      build.say(`${done === 1 ? "1 build is" : `${done} builds are`} up to date. ${moved ? `${moved} changed since you last read ${done === 1 ? "it" : "them"}.` : "Nothing changed."}`);
    });
  }

  rename = (r: Reference, label: string) => (label.trim() && label.trim() !== r.label ? this.work("Renaming", async () => this.take(await this.call<HubState>("rename", { id: r.id, label: label.trim() }))) : undefined);
  remove = (r: Reference) =>
    this.work("Removing", async () => {
      const next = await this.call<HubState>("remove", { id: r.id });
      // Its number can go to the next build that is added.
      this.ticked.delete(r.id);
      this.unsaved.delete(r.id);
      this.take(next);
    });

  /** Ticks and stars as clicked since the app started, and the ones still to be saved. */
  private ticked = new Map<number, { on: boolean; rank: number }>();
  private unsaved = new Set<number>();
  private saving = false;
  /** Shown at once and saved behind it: the whole state of each build, so nothing is ever flipped twice. */
  private mark(ids: number[], change: { on?: boolean; rank?: number }) {
    if (!this.state || !ids.length) return;
    for (const r of this.state.refs) {
      if (!ids.includes(r.id)) continue;
      this.ticked.set(r.id, { on: r.on, rank: r.rank, ...change });
      this.unsaved.add(r.id);
    }
    this.state = { ...this.state, refs: this.state.refs.map((r) => ({ ...r, ...this.ticked.get(r.id) })) };
    void this.saveTicks();
  }
  private async saveTicks() {
    if (this.saving) return;
    this.saving = true;
    try {
      while (this.unsaved.size) {
        const list = [...this.unsaved].map((id) => ({ id, ...this.ticked.get(id) }));
        this.unsaved.clear();
        await this.call("ticks", { list });
      }
    } catch (e) {
      this.problems = [`Your ticks could not be saved: ${message(e)}`];
    } finally {
      this.saving = false;
    }
  }
  rate = (id: number, rank: number) => this.mark([id], { rank });
  toggle = (id: number) => this.mark([id], { on: !this.refs.find((r) => r.id === id)?.on });
  /** Ticks or clears some of the list, leaving the rest as it is. */
  all = (on: boolean, which: Reference[]) => this.mark(which.filter((r) => r.on !== on).map((r) => r.id), { on });
  /** Everything there is to tick, and how much of it is. */
  readonly tally = $derived({ on: this.refs.filter((r) => r.on).length + world.styles.filter((s) => world.isOn(s.key)).length, of: this.refs.length + world.styles.length });
  everything(on: boolean) {
    this.all(on, this.refs);
    void this.allWorld(on);
  }

  // --- world lists
  private readGuide = (args: Record<string, unknown>) => build.run(() => this.call<Reference>("read", args), { user: false });
  async toggleWorld(key: string) {
    world.set(world.isOn(key) ? world.on.filter((k) => k !== key) : [...world.on, key]);
    await this.loadWorld();
  }
  allWorld(on: boolean) {
    world.set(on ? world.styles.map((s) => s.key) : []);
    return this.loadWorld();
  }
  /** Reads the ticked lists one after the other, whichever were ticked meanwhile included. */
  async loadWorld() {
    if (world.busy) return;
    const tried = new Set<string>();
    for (;;) {
      const next = world.styles.find((s) => world.isOn(s.key) && !tried.has(s.key));
      if (!next) return;
      tried.add(next.key);
      await world.load(next, this.readGuide);
    }
  }
  refreshWorld = (key: string) => {
    const s = world.styles.find((x) => x.key === key);
    return s && world.load(s, this.readGuide, true);
  };

  topFor: string | null | undefined = undefined;
  async loadTop() {
    const ascendancy = this.ascendancy;
    this.topFor = ascendancy;
    const tree = build.meta?.latestTreeVersion ?? null;
    const lists = await Promise.allSettled((["top", "new"] as const).map((sort) => communityApi.list({ game: game.current, ascendancy: ascendancy ?? undefined, sort })));
    const shared = new Map(lists.flatMap((l) => (l.status === "fulfilled" ? l.value.builds : [])).map((b) => [b.slug, b]));
    if (this.topFor !== ascendancy) return;
    const pool = candidates([...shared.values()], ascendancy, tree);
    this.top = curate(pool, 8);
    world.offer(pool);
    void this.loadWorld();
  }
  has = (c: Candidate) => this.refs.some((r) => (c.community ? r.source === `community:${c.id}` : r.source.split("#")[0] === c.url));
  addTop = (c: Candidate) =>
    this.work("Adding builds", async () => {
      const found = c.community ? await fromCommunity(c.community) : await find(c.url!);
      await this.add(found, c.community ? found.label : `${c.author} - ${c.title}`);
      this.suggested = [...new Set([...(this.suggested ?? []), found.source])];
      this.keep();
    });

  // --- characters and plans

  private syncing = false;
  async sync(name: string, quiet = false) {
    const run = async () => {
      const data = await gggCharacter("pc", name);
      const wasOpen = this.inGame && this.character?.name === name && !build.info?.unsaved;
      const next = await build.run(() => this.call<HubState>("sync", { name, data, account: ggg.account?.name }), { user: false });
      if (!next) return;
      this.take(next);
      // The open file was just rewritten with what the game has now.
      if (wasOpen && this.file) await this.load(this.file, false);
    };
    if (quiet) {
      if (this.busy || this.syncing) return;
      this.syncing = true;
      await run().catch(() => {});
      this.syncing = false;
    } else await this.work(`Getting ${name}`, run);
  }

  /** Keeps the character as it is in the game. Read on an engine of its own, so a build being worked on is left alone. */
  private autoSync() {
    const c = this.character;
    if (!c || !ggg.account || this.busy || build.busy > 0 || (this.inGame && build.info?.unsaved)) return;
    if (c.account && c.account !== ggg.account.name) return;
    if (Date.now() - Math.max(c.syncedAt, this.triedAt) < FRESH) return;
    this.triedAt = Date.now();
    void this.sync(c.name, true);
  }
  private triedAt = 0;

  pick = (name: string, account: string | null) =>
    this.work("Switching character", async () => {
      this.take(await this.call<HubState>("pick_character", { name, account }));
      await this.openCharacter();
    });
  forget = (name: string, account: string | null) => this.work("Removing", async () => this.take(await this.call<HubState>("forget_character", { name, account })));

  /** Opens a build file and stays on the tab the user is on. */
  async load(path: string, ask = true): Promise<boolean> {
    const view = build.view;
    const ok = (await build.loadFile(path, ask)) !== undefined;
    build.view = ok && view === "import" ? "overview" : view;
    return ok;
  }
  openCharacter = () => (this.owner ? this.load(`${this.builds}/My character/${this.owner}.xml`) : Promise.resolve(false));

  /** A free name after `base` in a project: "Bleed 2" follows "Bleed". */
  nextName(base: string, project = this.project) {
    const stem = base.replace(/ \d+(\.\d+)?$/, "");
    const taken = new Set(this.versions(project).map((p) => p.name.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    let n = 2;
    while (taken.has(`${stem} ${n}`.toLowerCase())) n++;
    return `${stem} ${n}`;
  }

  /** Writes a new plan and opens it. */
  async create(name: string, from: "character" | "open" | "blank" | "reference", more: Record<string, unknown> = {}) {
    if (from !== "open" && !((await this.settle()) && (await build.confirmReplace()))) return false;
    // From scratch still means your class and level, with nothing taken and nothing worn.
    if (from === "blank") more = { className: this.character?.className, ascendancy: this.character?.ascendancy, level: this.character?.level, ...more };
    const made = await this.work("Saving", async () => {
      const r = await build.run(() => this.call<{ path: string }>("new_plan", { name, from, owner: this.owner, project: this.project, ...more }), { user: false });
      if (!r) return false;
      await this.reloadPlans();
      return this.load(r.path, false);
    });
    return made ?? false;
  }
  async renamePlan(p: Plan, name: string) {
    if (!name.trim() || name.trim() === p.name) return;
    await this.work("Renaming", async () => {
      const ais = this.aisOf(p);
      await this.moved(p, await this.call<{ path: string }>("rename_plan", { path: p.path, name: name.trim() }));
      for (const x of ais) await this.moved(x, await this.call<{ path: string }>("rename_plan", { path: x.path, name: aiName(name.trim(), aiOf(x.name)!.n) }));
      await this.reloadPlans();
    });
  }
  /** What points at a build's file follows it to its new place. */
  private async moved(p: Plan, to: { path: string }) {
    if (same(p.path, this.game?.plan)) this.setGame(this.game!.target, to.path);
    const link = planner.linkFor(p.path);
    if (link) {
      planner.setLink(p.path, null);
      planner.setLink(to.path, link);
    }
    if (same(p.path, this.file)) await build.setFile(to.path);
  }

  // --- projects

  /** Makes a project with a first version in it, and opens that. */
  async newProject(name: string, from: "character" | "open" | "blank") {
    if (from !== "open" && !((await this.settle()) && (await build.confirmReplace()))) return false;
    const made = await this.work("Making the project", async () => {
      const r = await this.call<{ name: string }>("new_project", { owner: this.owner, name: name.trim() });
      await this.reloadPlans();
      return r.name;
    });
    return made ? this.create("Version 1", from, { project: made }) : false;
  }
  renameProject = (project: string, name: string) =>
    !name.trim() || name.trim() === project
      ? Promise.resolve(undefined)
      : this.work("Renaming", async () => {
          const inside = this.plans.filter((p) => p.owner === this.owner && p.project === project);
          const to = (await this.call<{ name: string }>("rename_project", { owner: this.owner, project, name: name.trim() })).name;
          this.moveTicks(project, to);
          if (this.lastProject === project) this.lastProject = to;
          if (this.ticksOf === `${this.owner}/${project}`) this.ticksOf = `${this.owner}/${to}`;
          await this.reloadPlans();
          for (const p of inside) {
            const now = this.plans.find((x) => x.owner === p.owner && x.project === to && x.name === p.name);
            if (now) await this.moved(p, now);
          }
        });
  async removeProject(project: string) {
    const inside = this.versions(project);
    if (this.plan?.project === project) return;
    if (inside.length && !(await confirm.ask({ title: `Remove ${project}?`, message: `Its ${inside.length === 1 ? "build moves" : `${inside.length} builds move`} to My plans\\Removed, so you can still get ${inside.length === 1 ? "it" : "them"} back.`, ok: "Remove" }))) return;
    await this.work("Removing", async () => {
      await this.call("remove_project", { owner: this.owner, project });
      this.moveTicks(project, null);
      await this.reloadPlans();
    });
  }
  movePlan(p: Plan, project: string | null) {
    if (p.project === project) return Promise.resolve(undefined);
    return this.work("Moving", async () => {
      const ais = this.aisOf(p);
      const name = this.versions(project).some((x) => x.name.toLowerCase() === p.name.toLowerCase()) ? this.nextName(p.name, project) : p.name;
      for (const x of [p, ...ais]) await this.moved(x, await this.call<{ path: string }>("move_plan", { owner: this.owner, path: x.path, project, name: x === p ? name : aiName(name, aiOf(x.name)!.n) }));
      await this.reloadPlans();
    });
  }
  async removePlan(p: Plan) {
    const ais = this.aisOf(p);
    if ([p, ...ais].some((x) => same(x.path, this.file))) return;
    if (!(await confirm.ask({ title: `Remove ${this.fullName(p)}?`, message: `${ais.length ? `It and its ${ais.length === 1 ? "AI version" : `${ais.length} AI versions`} move` : "Its file moves"} to My plans\\Removed, so you can still get ${ais.length ? "them" : "it"} back.`, ok: "Remove" }))) return;
    await this.work("Removing", async () => {
      for (const x of [p, ...ais]) await this.call("remove_plan", { path: x.path });
      await this.reloadPlans();
    });
  }
  /** Saves the open plan if it has a file of its own, so moving to another never asks. */
  async settle(): Promise<boolean> {
    if (!build.info?.unsaved || !this.plan) return true;
    return (await build.save()) !== undefined;
  }

  gains = (paths: number[][]) => this.call<Gain[]>("gain", { paths });
  /** What each path adds to one stat, in its own numbers. */
  statGains = (stat: string, paths: number[][]) => this.call<{ id: number; value: number | null }[]>("stat_gain", { stat, paths });
  takePath = (what: string, ids: number[]) => this.edit(what, () => this.call("take", { ids }));

  ask(prompt: string) {
    chat.input = prompt;
    if (!chat.open) chat.toggle();
  }
  /** The words of an engine error, for a line in a panel. */
  readonly say = (text: string) => stripPobText(text);
}

export const hub = new Hub();
if (import.meta.env.DEV) Object.assign(window, { dev: { hub, build, engine, world } });
