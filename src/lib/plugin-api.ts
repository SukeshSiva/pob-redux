// The only app module a plugin under plugins/ may import; `bun run check:plugins` enforces it.
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { overAssistant } from "$lib/ai/attachments";
import {
  appPaths, fetchBuildCode, gggCharacter, gggCharacters, isMaxrollGuideLink, isMobalyticsLink, listBuilds, listGameBuilds, openUrl, resolveMaxroll, resolveMobalytics,
  type BuildEntry, type GameCharacter,
} from "$lib/engine.svelte";
import { build } from "$lib/state/build.svelte";
import { chat } from "$lib/state/chat.svelte";
import { game, type Game } from "$lib/state/game.svelte";
import { ggg } from "$lib/state/ggg.svelte";
import { planner } from "$lib/state/planner.svelte";
import { pluginList, type PluginData, type PluginDef, type PluginFile, type PluginView } from "$lib/view-registry";

export { m } from "$lib/paraglide/messages";
export { default as Icon, type IconName } from "$lib/components/Icon.svelte";
export { default as ItemFrame } from "$lib/components/ItemFrame.svelte";
export type { TooltipLine } from "$lib/engine.svelte";
export { default as Kbd } from "$lib/components/Kbd.svelte";
export { default as MoreMenu, type MenuItem } from "$lib/components/MoreMenu.svelte";
export { default as TreeCanvas, type TreeGraph, type TreeLayers } from "$lib/components/TreeCanvas.svelte";
export { DrawList, cssColor, type CircleShape, type EdgePass, type Rect, type RGBA, type SpriteOpts } from "$lib/tree/gl";
export type { Arc, TNode, TreeModel } from "$lib/tree/model";
export { loadTree, type LoadedTree } from "$lib/tree/load";
/** The URL of a sheet that `LoadedTree.assets` names. */
export const treeSheetUrl = (file: string) => convertFileSrc(file, "pobasset");
export { LINE } from "$lib/tree/art";
export { readText as readClipboard, writeText as writeClipboard } from "@tauri-apps/plugin-clipboard-manager";
export { isTextField, keycaps, modKey, osKeys } from "$lib/keys";
export { moduleScope } from "$lib/state/module-scope.svelte";
export { scrollHint } from "$lib/scroll-hint";
export { formatDate } from "$lib/i18n/format";
export { itemArtUrl } from "$lib/item-art";
export { fetchBuildCode, isMaxrollGuideLink, isMobalyticsLink, listBuilds, openUrl, resolveMaxroll, resolveMobalytics };
/** Opens the file manager with this file or folder selected. */
export { revealItemInDir as showInFolder };
export type { BuildEntry, Game, GameCharacter, PluginData, PluginDef, PluginFile, PluginView };

export function definePlugin(def: PluginDef): PluginDef {
  return def;
}

export const openBuild = {
  get loaded() {
    return build.loaded;
  },
  get blank() {
    return build.blank;
  },
  /** Changes whenever PoB recalculates the build. */
  get rev() {
    return build.rev;
  },
  get name(): string | null {
    return build.info?.name ?? null;
  },
  /** The build's own file, or null before its first save. */
  get file(): string | null {
    return build.info?.file ?? null;
  },
  get unsaved(): boolean {
    return build.info?.unsaved ?? false;
  },
  /** Runs a call that edits the build, then refreshes every view. A failure shows in the app's error bar and gives undefined. */
  edit<T>(fn: () => Promise<T>): Promise<T | undefined> {
    return build.run(fn);
  },
  /** Refreshes every view after a call that leaves the build as it was, so it does not count as an edit. */
  borrow<T>(fn: () => Promise<T>): Promise<T | undefined> {
    return build.run(fn, { user: false });
  },
  /** Opens a build file and stays on this view. Asks first if the open build has unsaved changes; false if the user declined. */
  async open(path: string): Promise<boolean> {
    const view = build.view;
    const ok = (await build.loadFile(path)) !== undefined;
    if (ok) build.view = view;
    return ok;
  },
  async save(): Promise<boolean> {
    return (await build.save()) !== undefined;
  },
  /** Whether each save of the open build also updates its file in the game's Build Planner. */
  get inGame(): boolean {
    return planner.isAuto(planner.linkFor(build.info?.file));
  },
  /** Writes the open build to the game's Build Planner folder and keeps that file current on every save. Returns its path. */
  async sendToGame(): Promise<string> {
    const file = build.info?.file;
    if (!file) throw new Error("save the build first");
    let link = planner.linkFor(file);
    if (!link) {
      const { dir, builds } = await listGameBuilds();
      const taken = new Set(builds.map((b) => b.path.replace(/^.*[\\/]/, "").toLowerCase()));
      const stem = file.replace(/^.*[\\/]/, "").replace(/\.xml$/i, "");
      let name = `${stem}.build`;
      for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${stem} (${n}).build`;
      link = { mode: "current", target: `${dir}/${name}` };
    }
    const { paths } = await planner.write(link);
    planner.setLink(file, { ...link, auto: true, written: paths });
    return paths[0] ?? link.target;
  },
};

/** The Path of Exile account the user signed in with. */
export const account = {
  get name(): string | null {
    return ggg.account?.name ?? null;
  },
  signIn(): Promise<boolean> {
    return ggg.signIn();
  },
  characters(): Promise<GameCharacter[]> {
    return gggCharacters("pc");
  },
  /** The character as JSON text for the engine's `import_character`. */
  character(name: string): Promise<string> {
    return gggCharacter("pc", name);
  },
};

export async function buildsFolder(): Promise<string> {
  return (await appPaths()).builds_dir;
}

/** The Path of Building version whose game data this app carries, and that version's date. */
export async function gameData(): Promise<{ version: string; date: string } | null> {
  const { sync } = await appPaths();
  return sync && { version: sync.upstream_version, date: sync.upstream_commit_date };
}

/** Files dropped on the window, except on the assistant. `hover` follows a drag. Returns the way to stop listening. */
export function onFileDrop(drop: (paths: string[]) => void, hover: (on: boolean) => void): () => void {
  const off = getCurrentWebview().onDragDropEvent(({ payload }) => {
    if (payload.type === "leave") return hover(false);
    const mine = !overAssistant(payload.position);
    if (payload.type === "drop") {
      hover(false);
      if (mine) drop(payload.paths);
    } else hover(mine);
  });
  return () => void off.then((f) => f());
}

export const currentGame = {
  get id(): Game {
    return game.current;
  },
};

export const assistant = {
  /** Opens the assistant with `prompt` in its input, for the user to send. */
  start(prompt: string) {
    chat.input = prompt;
    if (!chat.open) chat.toggle();
  },
};

export type LanStatus = {
  running: boolean;
  plugin: string | null;
  url: string | null;
  address: string | null;
  qrSvg: string | null;
  phones: number;
  paired: PairedPhone[];
  warnings: ("plain-http" | "public-network" | "address-changed")[];
};

export type PairedPhone = { id: string; name: string; paired: number; lastUsed: number };

/** Serves the plugin's `phone/` files to browsers on the local network; the app owns the server, its token and the read-only method list. */
export function lanServer(id: string) {
  return {
    start() {
      const all = pluginList().find((p) => p.id === id)?.data?.[game.current] ?? {};
      const files = Object.fromEntries(
        Object.entries(all)
          .filter(([rel]) => rel.startsWith("phone/"))
          .map(([rel, f]) => [rel.slice("phone/".length), f]),
      );
      return invoke<LanStatus>("lan_start", { plugin: id, files });
    },
    stop: () => invoke<LanStatus>("lan_stop"),
    status: () => invoke<LanStatus>("lan_status"),
    forget: (phone?: string) => invoke<LanStatus>("lan_forget", { id: phone ?? null }),
    listen: (handler: (s: LanStatus) => void): Promise<UnlistenFn> => listen<LanStatus>("lan:status", (e) => handler(e.payload)),
  };
}

/** The plugin's native commands (`Plugin::command` in Rust) and the events it emits with `Host::emit`. */
export function pluginHost(id: string) {
  const file = (rel: string): string | null => {
    const f = pluginList().find((p) => p.id === id)?.data?.[game.current]?.[rel];
    if (!f) return null;
    const dot = rel.lastIndexOf(".");
    return convertFileSrc(`${id}/${f.hash}.${dot < 0 ? "bin" : rel.slice(dot + 1)}`, "pobplugin");
  };
  return {
    invoke: <T>(command: string, args?: unknown) => invoke<T>("plugin_call", { plugin: id, command, args: args ?? null }),
    listen: <T>(event: string, handler: (payload: T) => void): Promise<UnlistenFn> => listen<T>(`${id}:${event}`, (e) => handler(e.payload)),
    /** A URL for one of the open game's files in the plugin's `data`, or null when it lists no such file. */
    file,
    async json<T>(rel: string): Promise<T> {
      const url = file(rel);
      if (!url) throw new Error(`${id} has no file ${rel} for ${game.current}`);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${rel}: ${res.status}`);
      return (await res.json()) as T;
    },
  };
}
