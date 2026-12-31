import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "$lib/engine.svelte";
import { listen } from "@tauri-apps/api/event";
import { build } from "$lib/state/build.svelte";
import { getVersion } from "@tauri-apps/api/app";
import { newer } from "$lib/hub/progress";

const KEY = "pob-redux:update";
const DOWNLOAD_URL = "https://github.com/SukeshSiva/pob-redux/releases/latest";

export type UpdatePhase = "idle" | "checking" | "available" | "downloading" | "ready" | "error";
/** `self`: the app installs the update. `aur`: pacman does. `nix`: Nix does. `package`: a .deb or .rpm the user downloads. */
export type UpdateMethod = "self" | "aur" | "nix" | "package";

/**
 * App auto-update. Checks once shortly after boot, then only when asked.
 *
 * This fork's releases are zips. The app downloads the new one beside itself,
 * swaps it in on a restart and keeps the old one, so an update can be undone.
 */
class UpdateStore {
  phase = $state<UpdatePhase>("idle");
  version = $state<string | null>(null);
  notes = $state<string | null>(null);
  error = $state<string | null>(null);
  /** 0-100 while downloading, null when the server sends no length. */
  progress = $state<number | null>(null);
  /** Set when the user closes the banner, so it stays closed for that version. */
  dismissed = $state<string | null>(null);
  /** Linux package installs cannot self-update: the updater only replaces an AppImage. */
  method = $state<UpdateMethod>("self");

  /** The version an update replaced, which can be put back. */
  previous = $state<string | null>(null);

  get showBanner() {
    return (
      (this.phase === "available" || this.phase === "downloading" || this.phase === "ready") &&
      this.version !== this.dismissed
    );
  }

  init() {
    try {
      this.dismissed = localStorage.getItem(KEY);
    } catch {}
    invoke<UpdateMethod>("update_method")
      .then((v) => (this.method = v))
      .catch(() => {});
    invoke<string | null>("update_previous")
      .then((v) => (this.previous = v))
      .catch(() => {});
    // Let the engine finish booting before touching the network.
    setTimeout(() => void this.check(false), 4000);
  }

  dismiss() {
    this.dismissed = this.version;
    try {
      if (this.version) localStorage.setItem(KEY, this.version);
    } catch {}
  }

  openReleases() {
    return openUrl(DOWNLOAD_URL);
  }

  /** `manual` surfaces "you are up to date" and any error; the boot check is silent. */
  async check(manual = true) {
    if (this.phase === "downloading" || this.phase === "checking") return;
    this.phase = "checking";
    this.error = null;
    try {
      const [latest, mine] = await Promise.all([invoke<string>("latest_release"), getVersion()]);
      if (!newer(latest, mine)) {
        this.phase = "idle";
        this.version = null;
        return;
      }
      this.version = latest;
      this.phase = "available";
    } catch (e) {
      this.phase = manual ? "error" : "idle";
      if (manual) this.error = String(e);
      else console.warn("update check failed:", e);
    }
  }

  async install() {
    this.phase = "downloading";
    this.progress = null;
    const stop = await listen<number>("update-progress", (e) => (this.progress = e.payload));
    try {
      this.version = await invoke<string>("update_download");
      this.phase = "ready";
    } catch (e) {
      this.phase = "error";
      this.error = String(e);
      build.say(`The update did not work, and nothing was changed: ${this.error}`);
    } finally {
      stop();
    }
  }

  /** Swaps the versions and starts again. Unsaved work is asked about first. */
  async restart(undo = false) {
    if (!(await build.confirmReplace())) return;
    // Put back on purpose, so the banner does not offer the same one again at once.
    const left = undo ? await getVersion() : null;
    try {
      if (left) localStorage.setItem(KEY, left);
      await invoke("update_apply", { undo });
    } catch (e) {
      this.error = String(e);
      build.say(`Nothing was changed: ${this.error}`);
    }
  }
}

export const appUpdate = new UpdateStore();
