import { communityApi, fetchBuildCode, isMaxrollGuideLink, isMobalyticsLink, resolveMaxroll, resolveMobalytics } from "$lib/engine.svelte";
import { levelInName } from "./levels";

/** What the native side reads a build from: a link, a code, XML, a file, or a site's planner. */
export type Part = { name: string } & Record<string, string | number>;
export type Found = { label: string; source: string; main: Part; stages: Part[] };

const titled = (slug: string) => slug.replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase());
const isId = (slug: string) => /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(slug);
const isUrl = (s: string) => /^https?:\/\//i.test(s);

async function codeAt(url: string): Promise<{ part: Part; label: string }> {
  if (!isUrl(url)) return { part: { name: "", code: url }, label: "" };
  // A plain file on any site, as some guide sites offer their codes.
  const file = /([^/]+)\/([^/?#]+)\.(?:txt|xml)$/i.exec(url);
  if (file) return { part: { name: titled(file[2]!), url }, label: `${titled(file[1]!)} - ${titled(file[2]!)}` };
  const got = await fetchBuildCode(url);
  return { part: { name: "", code: got.code }, label: `${got.site} ${url.split("/").filter(Boolean).at(-1)}` };
}

/** The last part in level order: what the guide builds towards. */
const furthest = (parts: Part[]): Part => parts.reduce((a, b) => ((levelInName(b.name) ?? 100) >= (levelInName(a.name) ?? 100) ? b : a));

/** Reads a link, code or XML into one build with every stage its page offers. */
export async function find(line: string): Promise<Found> {
  if (!isUrl(line)) return { label: "", source: line.startsWith("<") ? "XML" : "Build code", main: line.startsWith("<") ? { name: "", xml: line } : { name: "", code: line }, stages: [] };
  if (isMobalyticsLink(line)) {
    const guide = await resolveMobalytics(line);
    const title = isId(guide.slug) ? "" : titled(guide.slug);
    const stages: Part[] = guide.variants.map((v) => ({ name: v.name, planner: v.json, id: v.id }));
    const wanted = /activeVariantId(?:%2C|,)([\w-]+)/i.exec(line)?.[1] ?? /#([\w-]+)$/.exec(line)?.[1];
    const linked = stages.find((s) => s.id === wanted);
    if (!linked && guide.pobCode) return { label: title || "Mobalytics build", source: line, main: (await codeAt(guide.pobCode)).part, stages };
    if (!stages.length) throw new Error("That page has no build this app can read.");
    const main = linked ?? furthest(stages);
    return { label: [title, linked || !title ? main.name : ""].filter(Boolean).join(" - "), source: line, main, stages };
  }
  if (isMaxrollGuideLink(line)) {
    const guide = await resolveMaxroll(line);
    const title = guide.title.replace(/( for Path of Exile| \| Maxroll| - Maxroll).*$/i, "");
    const stages: Part[] = guide.planners.flatMap((p) => p.builds.map((b, i) => ({ name: b.level ? `${b.name} (lvl ${b.level})` : b.name, maxroll: p.json, profile: i, id: `${p.url}#${i}` })));
    const linked = stages.find((s) => s.id === line || String(s.id).endsWith(line.replace(/^https?:\/\/(www\.)?/, "")));
    if (stages.length) return { label: linked ? `${title} - ${linked.name}` : title, source: line, main: linked ?? furthest(stages), stages };
    if (!guide.links.length) throw new Error("That page has no build this app can read.");
    return { label: title, source: line, main: (await codeAt(guide.links.at(-1)!.url)).part, stages: [] };
  }
  const { part, label } = await codeAt(line);
  return { label, source: line, main: part, stages: [] };
}

export async function fromCommunity(b: { slug: string; title: string; author: string; code_hash: string }): Promise<Found> {
  return { label: `${b.title} (${b.author})`, source: `community:${b.slug}`, main: { name: "", code: await communityApi.code(b.code_hash) }, stages: [] };
}
