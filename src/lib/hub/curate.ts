import type { CommunityBuild } from "$lib/engine.svelte";

export type Candidate = {
  id: string;
  title: string;
  author: string;
  site: string;
  mainSkill: string | null;
  ascendancy: string | null;
  /** A page for the watchlist to read, or null for a community build. */
  url: string | null;
  community: CommunityBuild | null;
  /** How much players and time speak for it, 0 to 1. */
  trust: number;
  /** The way of playing it belongs to; builds without one are grouped by main skill. */
  style?: string;
  /** Why it is in the list, in plain words. */
  why: string;
};

/** Written guides, picked by hand because the sites have no list an app may read. */
export const GUIDES: Omit<Candidate, "id" | "community" | "why">[] = [
  { title: "Eviscerate", author: "Maxroll", site: "Maxroll", mainSkill: "Eviscerate", ascendancy: "Master at Arms", url: "https://maxroll.gg/poe2/planner/jr1ndh02", trust: 0.8, style: "Eviscerate" },
  { title: "Explosive Bleed", author: "P4wnyhof", site: "Mobalytics", mainSkill: "Perforate", ascendancy: "Master at Arms", url: "https://mobalytics.gg/poe-2/builds/p4wnyhofs-explosive-bleed-master-at-arms-duelist", trust: 0.8, style: "Bleed" },
  { title: "Cyclone to endgame", author: "CyclonDefinitiv", site: "Mobalytics", mainSkill: "Cyclone", ascendancy: "Master at Arms", url: "https://mobalytics.gg/poe-2/profile/cyclon-definitiv/builds/1-0-cyclon-s-definitiv-guide-to-cyclone", trust: 0.7, style: "Cyclone" },
  { title: "Eviscerate, definitive", author: "CyclonDefinitiv", site: "Mobalytics", mainSkill: "Eviscerate", ascendancy: "Master at Arms", url: "https://mobalytics.gg/poe-2/builds/definitiv-master-at-arms-eviscerate", trust: 0.75, style: "Eviscerate" },
  { title: "Duelist starter", author: "Lowepe", site: "Mobalytics", mainSkill: "Eviscerate", ascendancy: "Master at Arms", url: "https://mobalytics.gg/poe-2/builds/duelist-starter-lowepe", trust: 0.65, style: "Eviscerate" },
  { title: "Charged Slash maps", author: "ronarray", site: "poexile.com", mainSkill: "Charged Slash", ascendancy: "Master at Arms", url: "https://poexile.com/builds/charged-slash-duelist-ronarray/maps.txt", trust: 0.6, style: "Cyclone" },
  { title: "Cyclone maps", author: "ScionCutie", site: "poexile.com", mainSkill: "Cyclone", ascendancy: "Master at Arms", url: "https://poexile.com/builds/cyclone-master-at-arms-scioncutie-ko/maps.txt", trust: 0.6, style: "Cyclone" },
  { title: "Eviscerate maps", author: "Warlug", site: "poexile.com", mainSkill: "Eviscerate", ascendancy: "Master at Arms", url: "https://poexile.com/builds/eviscerate-master-at-arms-warlug/maps.txt", trust: 0.6, style: "Eviscerate" },
  { title: "Cyclone and Charged Slash", author: "ronarray", site: "Mobalytics", mainSkill: "Cyclone", ascendancy: "Master at Arms", url: "https://mobalytics.gg/poe-2/builds/cyclone-duelist-build-leveling-starter", trust: 0.75, style: "Cyclone" },
  { title: "Flash Step Eviscerate", author: "fgkorbyn21", site: "Mobalytics", mainSkill: "Eviscerate", ascendancy: "Master at Arms", url: "https://mobalytics.gg/poe-2/builds/fgkorbyn21-eviscerate-duelist", trust: 0.7, style: "Eviscerate" },
  { title: "Duelist Bleed", author: "cpreczewski", site: "Mobalytics", mainSkill: "Perforate", ascendancy: "Master at Arms", url: "https://mobalytics.gg/poe-2/profile/cpreczewski-59z4li/builds/cba375ed-7f82-4317-9e2c-452d74ed7e4d", trust: 0.5, style: "Bleed" },
  { title: "Stormlord Duelist", author: "imortilize", site: "Mobalytics", mainSkill: null, ascendancy: "Master at Arms", url: "https://mobalytics.gg/poe-2/builds/imortilize-storm-lord-duelist-endgame", trust: 0.65, style: "Stormlord" },
  { title: "Forge of the Molten One", author: "talkativetri", site: "Mobalytics", mainSkill: "Sunder", ascendancy: "Master at Arms", url: "https://mobalytics.gg/poe-2/builds/master-at-arms-maces-swords-forge-of-the-molten-one", trust: 0.6, style: "Maces and swords" },
];

const DAY = 86_400_000;

/** Votes count double, imports show use, and a build nobody touched for a month fades. */
export function trustOf(b: Pick<CommunityBuild, "votes" | "imports" | "updated_at" | "tree_version">, latestTree: string | null, now = Date.now()): number {
  const liked = Math.min(1, Math.log1p(b.votes * 2 + b.imports) / Math.log(200));
  const age = Math.max(0, now - Date.parse(b.updated_at)) / DAY;
  const fresh = Number.isFinite(age) ? Math.exp(-age / 45) : 0.3;
  const current = !latestTree || !b.tree_version || b.tree_version === latestTree ? 1 : 0.4;
  return (0.25 + 0.45 * liked + 0.3 * fresh) * current;
}

export function candidates(community: CommunityBuild[], ascendancy: string | null, latestTree: string | null): Candidate[] {
  const guides = GUIDES.filter((g) => g.ascendancy === ascendancy).map((g) => ({ ...g, id: g.url!, community: null, why: "Written guide" }));
  const shared = community
    .filter((b) => !b.hidden && (!ascendancy || b.ascendancy === ascendancy))
    .map((b) => ({
      id: b.slug,
      title: b.title,
      author: b.author,
      site: "PoB Redux community",
      mainSkill: b.main_skill,
      ascendancy: b.ascendancy,
      url: null,
      community: b,
      trust: trustOf(b, latestTree),
      why: `${b.votes} ${b.votes === 1 ? "vote" : "votes"}, ${b.imports} ${b.imports === 1 ? "import" : "imports"}`,
    }));
  return [...guides, ...shared];
}

/** Takes the most trusted build, then the next that brings something new: each repeat of a skill, author or site costs trust. */
export function curate(pool: Candidate[], n = 6): Candidate[] {
  const left = [...pool];
  const out: Candidate[] = [];
  const seen = (key: "mainSkill" | "author" | "site", c: Candidate) => out.filter((o) => o[key] !== null && o[key] === c[key]).length;
  while (left.length && out.length < n) {
    const worth = (c: Candidate) => c.trust * 0.5 ** seen("mainSkill", c) * 0.7 ** seen("author", c) * 0.9 ** seen("site", c);
    let best = 0;
    for (let i = 1; i < left.length; i++) if (worth(left[i]!) > worth(left[best]!)) best = i;
    out.push(left.splice(best, 1)[0]!);
  }
  return out;
}

export type Style = { key: string; name: string; guides: Candidate[] };
/** The ways of playing a class that carry the most trust, each with its best builds, one per author. */
export function styles(pool: Candidate[], n = 5, each = 5): Style[] {
  const groups = new Map<string, Candidate[]>();
  for (const c of [...pool].sort((a, b) => b.trust - a.trust)) {
    const name = c.style ?? c.mainSkill;
    if (!name) continue;
    const list = groups.get(name) ?? [];
    groups.set(name, list);
    if (list.length < each && !list.some((o) => o.author.toLowerCase() === c.author.toLowerCase())) list.push(c);
  }
  const worth = (s: Style) => s.guides.reduce((sum, c) => sum + c.trust, 0);
  return [...groups].map(([name, guides]) => ({ key: `${guides[0]!.ascendancy ?? ""}/${name}`, name, guides })).sort((a, b) => worth(b) - worth(a)).slice(0, n);
}
