import { invoke } from "@tauri-apps/api/core";
import { untrack } from "svelte";
import { appPaths, communityApi, engine, gggCharacter, type EditHistory, type GemFact } from "$lib/engine.svelte";
import { formatNumber } from "$lib/i18n/format";
import { build } from "$lib/state/build.svelte";
import { chat } from "$lib/state/chat.svelte";
import { confirm } from "$lib/state/confirm.svelte";
import { game } from "$lib/state/game.svelte";
import { ggg } from "$lib/state/ggg.svelte";
import { stripPobText } from "$lib/pobtext";
import type { ShareHeat } from "$lib/tree/scene";
import type { TreeModel } from "$lib/tree/model";
import { ascendancyAt, pointsAt, stepped, STEPS, type StepMode } from "./steps";
import { blendSkills, countNodes, heatAt, heatShare, nodeShare, type Snapshot } from "./levels";
import { find, fromCommunity, type Found } from "./links";
import { candidates, curate, GUIDES, type Candidate } from "./curate";
import { setups, world } from "./world.svelte";
import type { Character, Gain, HubState, Plan, Reference } from "./types";

const KEY = "pob-redux:hub";
const FRESH = 2 * 60_000;
export const ENHANCED = " (AI enhanced)";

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
  /** Views showing PoB's own full screen in place of the simple one. */
  advanced = $state<Record<string, boolean>>({});
  /** How the tree shows the watchlist: lines by popularity against yours, or PoB's tree with "3/4" on each passive. */
  look = $state<"heat" | "counts">("heat");
  /** Your stars decide how much a build counts; off, every build counts the same. */
  stars = $state(true);
  /** The character level the watchlist is read at; null shows each build as it ends up. */
  level = $state<number | null>(null);
  /** How the levels to pick from are split. */
  steps = $state<StepMode>("acts");
  /** Marks on the tree over the overlay: the passives of the open build, and the ones the app would take next. */
  markMine = $state(false);
  markNext = $state(false);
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
  /** Names for a hover text, the user's own first. */
  names(refs: { label: string; ref: { id: number; source: string } }[]) {
    const part = (title: string, app: boolean) => {
      const list = refs.filter((r) => this.byApp(r.ref) === app).map((r) => `  ${r.label}`);
      return list.length ? [title, ...list] : [];
    };
    return [...part("Yours", false), ...part("From the app", true)].join("\n");
  }

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      if (typeof saved.watch === "boolean") this.watch = saved.watch;
      if (typeof saved.mine === "boolean") this.mine = saved.mine;
      if (saved.advanced && typeof saved.advanced === "object") this.advanced = saved.advanced;
      if (saved.steps in STEPS) this.steps = saved.steps;
      this.markMine = saved.markMine === true;
      this.markNext = saved.markNext === true;
      this.atMine = saved.atMine === true;
      if (typeof saved.level === "number") this.level = this.stone(saved.level);
      if (saved.look === "counts") this.look = saved.look;
      if (Array.isArray(saved.suggested)) this.suggested = saved.suggested;
      if (typeof saved.stars === "boolean") this.stars = saved.stars;
    } catch {}
  }

  private keep() {
    localStorage.setItem(KEY, JSON.stringify({ watch: this.watch, mine: this.mine, advanced: this.advanced, level: this.level, atMine: this.atMine, steps: this.steps, markMine: this.markMine, markNext: this.markNext, look: this.look, stars: this.stars, suggested: this.suggested }));
  }
  setWatch(on: boolean) {
    this.watch = on;
    this.keep();
  }
  setMine(on: boolean) {
    this.mine = on;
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
  setLook(look: "heat" | "counts") {
    this.look = look;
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
  setMark(which: "mine" | "next", on: boolean) {
    if (which === "mine") this.markMine = on;
    else this.markNext = on;
    this.keep();
  }
  private step(r: Reference, level = this.level): Snapshot {
    const tree = this.model?.version === r.treeVersion ? this.model : null;
    return stepped(r, level, { nodes: tree?.nodes ?? null, gemLevel: (name) => this.facts[name]?.level });
  }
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
  readonly gearOf = $derived<Reference[]>([...this.refs.filter((r) => r.on), ...this.worldOn.flatMap((w) => w.builds)]);
  /** Each ticked build at the chosen level. A guide counts once, however many versions it lists. */
  readonly shown = $derived<{ id: number; label: string; ref: Reference; snap: Snapshot; rank: number }[]>([
    ...this.refs.filter((r) => r.on).map((r) => ({ id: r.id, label: r.label, ref: r, snap: this.step(r), rank: this.stars ? r.rank : 1 })),
    ...this.worldOn.flatMap((w) =>
      w.builds.flatMap((r) => (this.level === null ? setups(r, this.gearOf.length === 1) : [this.step(r)]).map((snap, i) => ({ id: r.id - i, label: snap.name === r.label ? r.label : `${r.label} (${snap.name.split(" - ")[0]})`, ref: r, snap, rank: 1 }))),
    ),
  ]);
  /** What the ticked builds do at a level, whichever level the tabs show. */
  atLevel(level: number) {
    const builds = this.watch ? this.gearOf.map((r) => ({ id: r.id, ref: r, snap: this.step(r, level), rank: r.id > 0 && this.stars ? r.rank : 1 })) : [];
    const onTree = builds.filter((b) => b.ref.treeVersion === build.tree?.treeVersion && b.snap.nodes.length);
    return {
      builds,
      weight: builds.reduce((n, b) => n + b.rank, 0),
      skills: blendSkills(builds.map((b) => ({ id: b.id, skills: b.snap.skills, rank: b.rank }))),
      shares: nodeShare(onTree.map((b) => ({ nodes: b.snap.nodes, rank: b.rank }))),
    };
  }
  /** Every gem in the open build, by name. */
  readonly myGems = $derived(new Set((build.skills?.socketGroups ?? []).flatMap((g) => g.gems.map((x) => x.nameSpec ?? x.name ?? ""))));
  readonly skills = $derived(blendSkills(this.shown.map((s) => ({ id: s.id, skills: s.snap.skills, rank: s.rank }))));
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
  private readonly floor = $derived(this.minShare > 0 ? heatAt(this.minShare, this.onTree.map((s) => s.rank)) - 1e-6 : 0);
  readonly heat = $derived<ShareHeat | null>(this.shares && this.look === "heat" ? { share: this.minShare > 0 ? new Map([...this.shares].filter(([, t]) => t >= this.floor)) : this.shares } : null);
  /** How many of the shown builds take each passive, for the counts view. */
  readonly counts = $derived(this.shares && this.look === "counts" ? { total: this.onTree.length, taken: new Map([...this.nodeCounts].filter(([id]) => this.nodeShares.get(id)! >= this.minShare - 1e-6)) } : null);
  /** One ticked build shows as itself: what it takes and you do not, and the other way round. */
  readonly single = $derived(this.watch && this.onTree.length === 1 ? new Set(this.onTree[0]!.snap.nodes) : null);

  /** PoB calls a class without an ascendancy "None". */
  readonly ascendancy = $derived([build.info?.ascendClassName, this.character?.ascendancy].find((a) => a && a !== "None") ?? null);
  /** Points the open build can still spend at its own level; below zero when it spends more than that level gives. */
  readonly spare = $derived.by(() => {
    const [pts, level] = [build.info?.points, build.info?.level];
    if (!pts || !level) return null;
    const extra = pts.max - pointsAt(100);
    return { main: pointsAt(level) + extra - pts.used, ascendancy: Math.max(0, Math.min(pts.ascMax, ascendancyAt(level)) - pts.ascUsed) };
  });
  readonly owner = $derived(this.character ? fileName(this.character.name) : null);
  readonly myPlans = $derived(this.plans.filter((p) => (p.owner === null || p.owner === this.owner) && !p.name.endsWith(ENHANCED)));
  readonly file = $derived(build.info?.file ?? null);
  readonly inGame = $derived(!!this.owner && same(this.file, `${this.builds}/My character/${this.owner}.xml`));
  readonly plan = $derived(this.plans.find((p) => same(p.path, this.file)) ?? null);
  readonly enhanced = $derived(this.plan?.name.endsWith(ENHANCED) ?? false);
  /** The hand-made plan behind the open one, and its enhanced copy. */
  readonly base = $derived(this.plan && this.enhanced ? (this.plans.find((p) => p.owner === this.plan!.owner && p.name + ENHANCED === this.plan!.name) ?? null) : this.plan);
  readonly twin = $derived(this.base ? (this.plans.find((p) => p.owner === this.base!.owner && p.name === this.base!.name + ENHANCED) ?? null) : null);

  call<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
    return invoke<T>("plugin_call", { plugin: "build-blend", command, args: { builds: this.builds, ...args } });
  }

  private take(next: HubState) {
    this.state = next;
    if (next.problems?.length) this.problems = [...this.problems, ...next.problems];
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
      $effect(() => {
        if (ggg.account && this.character) untrack(() => void this.autoSync());
      });
      $effect(() => {
        const timer = setInterval(() => void this.autoSync(), 60_000);
        return () => clearInterval(timer);
      });
    });
  }

  private opened = "";
  private async open(g: string) {
    if (this.opened === g) return;
    this.opened = g;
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
    this.plans = await this.call<Plan[]>("plans");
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

  /** Adds a gem by name: a support to `group`, anything else as a skill of its own. */
  addGem(name: string, group?: number) {
    const fact = this.facts[name];
    if (!fact) return Promise.resolve(undefined);
    return this.edit(`Added ${name}`, async () => {
      const at = group ?? (await engine.addSocketGroup()).groupIndex;
      return engine.addGem(at, fact.gemId);
    });
  }

  /** The skills damage can be measured on. */
  readonly attacks = $derived(
    (build.skills?.socketGroups ?? [])
      .filter((g) => g.enabled && !g.mercenary && g.duplicateOf === undefined && g.gems.some((x) => !x.support && x.enabled && this.facts[x.nameSpec ?? ""]?.kind !== "spirit"))
      .map((g) => ({ index: g.index, main: g.isMainSkill, name: g.gems.find((x) => !x.support)?.nameSpec ?? g.displayLabel ?? `Skill ${g.index}` })),
  );
  setMain = (index: number) => this.edit(`Damage measured on ${this.attacks.find((a) => a.index === index)?.name ?? "another skill"}`, () => engine.setMainSkill(index));
  /** Tries every skill as the main one and keeps the one that hits hardest. */
  strongest() {
    return this.edit("Damage measured on your strongest skill", async () => {
      let best = { index: this.attacks.find((a) => a.main)?.index ?? this.attacks[0]!.index, dps: -1 };
      for (const a of this.attacks) {
        await engine.setMainSkill(a.index);
        const { stats } = await engine.getOverviewStats(["CombinedDPS", "Minion.CombinedDPS"]);
        const dps = Math.max(Number(stats.CombinedDPS ?? 0), Number(stats["Minion.CombinedDPS"] ?? 0));
        if (dps > best.dps) best = { index: a.index, dps };
      }
      return engine.setMainSkill(best.index);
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
      for (const r of list.filter((x) => /^(https?:\/\/|community:)/.test(x.source))) {
        try {
          if (r.source.startsWith("community:")) {
            await this.add(await fromCommunity(await communityApi.detail(r.source.slice(10), true)), r.label);
          } else await this.add(await find(r.source), r.label);
          done++;
        } catch (e) {
          this.problems = [...this.problems, `${r.label}: ${message(e)}`];
        }
      }
      build.say(done === 1 ? "1 build is up to date." : `${done} builds are up to date.`);
    });
  }

  rename = (r: Reference, label: string) => (label.trim() && label.trim() !== r.label ? this.work("Renaming", async () => this.take(await this.call<HubState>("rename", { id: r.id, label: label.trim() }))) : undefined);
  remove = (r: Reference) => this.work("Removing", async () => this.take(await this.call<HubState>("remove", { id: r.id })));

  /** Ticks answer at once; the native side follows. */
  private ticks(change: (r: Reference) => boolean, command: string, args: Record<string, unknown>) {
    if (!this.state) return;
    this.state = { ...this.state, refs: this.state.refs.map((r) => ({ ...r, on: change(r) })) };
    void this.call(command, args).catch((e: unknown) => (this.problems = [message(e)]));
  }
  rate(id: number, rank: number) {
    if (!this.state) return;
    this.state = { ...this.state, refs: this.state.refs.map((r) => (r.id === id ? { ...r, rank } : r)) };
    void this.call("rank", { id, rank }).catch((e: unknown) => (this.problems = [message(e)]));
  }
  toggle = (id: number) => this.ticks((r) => (r.id === id ? !r.on : r.on), "toggle", { id });
  only = (id: number) => this.ticks((r) => r.id === id, "only", { id });
  /** Ticks or clears some of the list, leaving the rest as it is. */
  all(on: boolean, which: Reference[]) {
    const ids = new Set(which.filter((r) => r.on !== on).map((r) => r.id));
    if (!this.state || !ids.size) return;
    this.state = { ...this.state, refs: this.state.refs.map((r) => (ids.has(r.id) ? { ...r, on } : r)) };
    void (async () => {
      for (const id of ids) await this.call("toggle", { id });
    })().catch((e: unknown) => (this.problems = [message(e)]));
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

  private autoSync() {
    const c = this.character;
    if (!c || !ggg.account || this.busy || build.busy > 0 || build.info?.unsaved) return;
    if (c.account && c.account !== ggg.account.name) return;
    if (Date.now() - c.syncedAt > (this.synced ? 15 * 60_000 : FRESH)) {
      this.synced = true;
      void this.sync(c.name, true);
    }
  }
  private synced = false;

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

  /** A free name after `base`: "Bleed 2" follows "Bleed". */
  nextName(base: string) {
    const stem = base.replace(/ \d+(\.\d+)?$/, "");
    const taken = new Set(this.plans.map((p) => p.name.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    let n = 2;
    while (taken.has(`${stem} ${n}`.toLowerCase())) n++;
    return `${stem} ${n}`;
  }

  /** Writes a new plan and opens it. */
  async create(name: string, from: "character" | "open" | "blank" | "reference", more: Record<string, unknown> = {}) {
    if (from !== "open" && !(await build.confirmReplace())) return false;
    const made = await this.work("Saving", async () => {
      const r = await build.run(() => this.call<{ path: string }>("new_plan", { name, from, owner: this.owner, ...more }), { user: false });
      if (!r) return false;
      await this.reloadPlans();
      return this.load(r.path, false);
    });
    return made ?? false;
  }
  async renamePlan(p: Plan, name: string) {
    if (!name.trim() || name.trim() === p.name) return;
    await this.work("Renaming", async () => {
      const open = same(p.path, this.file);
      const r = await this.call<{ path: string }>("rename_plan", { path: p.path, name: name.trim() });
      if (open) await build.setFile(r.path);
      await this.reloadPlans();
    });
  }
  async removePlan(p: Plan) {
    if (same(p.path, this.file)) return;
    if (!(await confirm.ask({ title: `Remove ${p.name}?`, message: "Its file moves to My plans\\Removed, so you can still get it back.", ok: "Remove" }))) return;
    await this.work("Removing", async () => {
      await this.call("remove_plan", { path: p.path });
      await this.reloadPlans();
    });
  }
  /** Saves the open plan if it has a file of its own, so moving to another never asks. */
  async settle(): Promise<boolean> {
    if (!build.info?.unsaved || !this.plan) return true;
    return (await build.save()) !== undefined;
  }

  gains = (paths: number[][]) => this.call<Gain[]>("gain", { paths });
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
