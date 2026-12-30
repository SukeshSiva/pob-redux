import { invoke } from "@tauri-apps/api/core";

export type Site = { name: string; url: string };
export type Area = { x: number; y: number; w: number; h: number };
const KEY = "pob-redux:hub-sites";
/** A site nobody looked at for this long gives its memory back. */
const IDLE = 5 * 60_000;

/** A pasted address as a full link, or null when it is no website. */
export function siteUrl(text: string): string | null {
  const raw = text.trim();
  if (!raw || /\s/.test(raw)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    return (u.protocol === "https:" || u.protocol === "http:") && /[^.]\.[a-z]{2,}$/i.test(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}
export const siteName = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** The user's bookmarked websites and the one that is open. */
class Sites {
  list = $state.raw<Site[]>([{ name: "poe.ninja", url: "https://poe.ninja/poe2/builds" }]);
  open = $state.raw<Site | null>(null);
  page = $state("");
  loading = $state(false);
  error = $state<string | null>(null);
  adding = $state(false);
  /** The bookmark the pane was last sent to, so opening it again keeps the page the user was on. */
  private sent: string | null = null;
  private idle: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (Array.isArray(saved)) this.list = saved.filter((s) => typeof s?.name === "string" && siteUrl(s?.url ?? ""));
    } catch {}
  }

  private keep(list: Site[]) {
    this.list = list;
    localStorage.setItem(KEY, JSON.stringify(list));
  }
  has = (url: string) => this.list.some((s) => s.url === url);
  add(url: string, name = "") {
    if (!this.has(url)) this.keep([...this.list, { name: name.trim() || siteName(url), url }]);
    this.adding = false;
    this.show(this.list.find((s) => s.url === url)!);
  }
  rename(site: Site, name: string) {
    const next = { ...site, name: name.trim() || siteName(site.url) };
    this.keep(this.list.map((s) => (s.url === site.url ? next : s)));
    if (this.open?.url === site.url) this.open = next;
  }
  remove(site: Site) {
    this.keep(this.list.filter((s) => s.url !== site.url));
    if (this.open?.url === site.url) void this.close();
  }

  show(site: Site) {
    clearTimeout(this.idle);
    this.error = null;
    this.open = site;
  }
  /** Puts the open site in `area`. */
  async place(area: Area) {
    const site = this.open;
    if (!site) return;
    const fresh = this.sent !== site.url;
    if (fresh) {
      this.sent = site.url;
      this.page = site.url;
      this.loading = true;
    }
    try {
      await invoke("site_show", { url: fresh ? site.url : null, area });
      if (!this.open) await invoke("site_hide");
    } catch (e) {
      this.sent = null;
      this.loading = false;
      this.error = String(e);
    }
  }
  area = (area: Area) => void invoke("site_area", { area }).catch(() => {});
  cover = () => void invoke("site_hide").catch(() => {});
  go = (to: "back" | "forward" | "reload") => void invoke("site_go", { to }).catch(() => {});
  url = () => invoke<string>("site_url").catch(() => this.page);

  /** Back to the app. The page stays as it was for a while, in case the user comes back to it. */
  leave = () => {
    if (!this.open) return;
    this.open = null;
    this.cover();
    clearTimeout(this.idle);
    this.idle = setTimeout(() => void this.close(), IDLE);
  };
  async close() {
    this.open = null;
    this.sent = null;
    await invoke("site_close").catch(() => {});
  }
}
export const sites = new Sites();
