/** Why one thing is suggested over another, in a few plain sentences. Every number here was measured by the engine. */

type Passive = { name: string; path: number[]; builds: number; total: number; damage: number | null; defence: number | null; worth: number; stats?: string[] };
type Scored = { name: string; gain: number };
type Moved = { label: string; text: string; good: boolean };

const TINY = 0.0005;
const round = (v: number) => {
  const p = Math.abs(v * 100);
  return `${p < 10 ? Math.round(p * 10) / 10 : Math.round(p)}%`;
};
const list = (all: string[]) => (all.length < 2 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`);
const points = (n: number) => `${n} ${n === 1 ? "point" : "points"}`;
const sum = (v: { damage: number | null; defence: number | null }) =>
  list([
    [v.damage, "damage"],
    [v.defence, "toughness"],
  ].flatMap(([n, what]) => (typeof n === "number" && Math.abs(n) >= TINY ? [`${n > 0 ? "+" : "-"}${round(n)} ${what}`] : [])));
const agree = (n: number, of: number, verb: string, who = "builds you watch") => {
  if (of < 2) return "";
  const share = n / of;
  return share >= 0.6 ? `${n} of the ${of} ${who} ${verb} it, so it is a proven pick.` : share >= 0.3 ? `${n} of the ${of} ${who} ${verb} it.` : `Only ${n} of the ${of} ${who} ${n === 1 ? `${verb}s` : verb} it, so the case for it is what it does for your own build.`;
};
const join = (...parts: string[]) => parts.filter(Boolean).join(" ");

/** `all` is the list it was ranked in, best first. */
export function passiveWhy(p: Passive, all: Passive[]): string {
  const at = all.findIndex((x) => x.name === p.name && x.path.at(-1) === p.path.at(-1));
  const [first, next] = [all[0], all[at + 1]];
  const gain = sum(p);
  const cost = p.path.length;
  // The lines that make the number come first; a passive can have five.
  const key = (p.damage ?? 0) >= (p.defence ?? 0) ? /damage|critical|attack speed|skill speed|penetrat|bleed|magnitude/i : /armour|evasion|energy shield|life|resist|block|deflect/i;
  const lines = [...(p.stats ?? [])].sort((a, b) => Number(key.test(b)) - Number(key.test(a)));
  const gives = lines.length ? `It gives ${list(lines.slice(0, 2).map((s) => s.replace(/\s*\n\s*/g, " ")))}.` : "";
  const what = gain ? `On your build that comes to ${gain} for ${points(cost)}${cost > 1 ? ", counting the passives on the way" : ""}.` : `It doesn't move your damage or toughness, so it is here because other builds take it, often for something those two numbers don't show.`;
  const per = (x: Passive) => `${sum(x) || "no measured gain"} for ${points(x.path.length)}`;
  const each = (x: Passive) => ((x.damage ?? 0) + (x.defence ?? 0)) / x.path.length;
  let versus = "";
  if (at > 0 && first) versus = first.worth - p.worth < TINY ? `It is about as good as ${first.name}, so either can go first.` : each(first) > each(p) ? `${first.name} does more with each point (${per(first)}), so take that one first.` : `${first.name} (${per(first)}) goes first, as more builds agree on it for what it costs.`;
  else if (next) versus = p.worth - next.worth < TINY ? `${next.name} is about as good.` : `It comes before ${next.name} (${per(next)}) because ${each(p) > each(next) ? "you get more for each point" : p.builds / p.path.length > next.builds / next.path.length ? "more builds agree on it for what it costs" : "damage counts a little more than toughness here"}.`;
  return join(gives, what, versus, agree(p.builds, p.total, "take"));
}

/** A support that took another's socket. Both gains are against the gem that was there. */
export function supportWhy(s: { skill: string; out: string; into: string; gain: number; others: Scored[]; users: number; of: number; who?: string; uncut?: string; warning?: string | null }): string {
  const second = s.others.filter((o) => o.name !== s.into).sort((a, b) => b.gain - a.gain)[0];
  return join(
    `In this socket ${s.into} gives ${s.skill} ${round(s.gain)} more damage than ${s.out}.`,
    second ? (second.gain > TINY ? `The next best was ${second.name} with ${round(second.gain)}.` : `Nothing else that fits beat ${s.out}.`) : "",
    s.warning ? `The price: ${s.warning.replace(/\.?$/, ".")}` : "",
    s.of ? agree(s.users, s.of, "use", s.who) || (s.users ? "The build you watch uses it too." : "") : "You have no builds ticked, so this rests on the numbers alone.",
    s.uncut ? `You need an ${s.uncut}.` : "",
  );
}

/** A support that measured best and was still left out, because no watched build trusts it. */
export const supportLeftOut = (s: { out: string; name: string; gain: number; of: number; who?: string; about: string }) =>
  join(`On paper it gives ${round(s.gain)} more damage than ${s.out}, but none of the ${s.of} ${s.who ?? "builds you watch"} use it, so your ${s.out} stays. That mostly means a catch the damage number doesn't show.`, s.about ? `What it does: ${s.about.replace(/\s*\n\s*/g, " ").replace(/\.?$/, ".")}` : "");

/** A support that measures better than one more builds trust: the builds win. */
export const supportOutvoted = (s: { skill: string; out: string; into: string; gain: number; kept: number; users: number; of: number; who: string }) =>
  `On paper ${s.into} gives ${s.skill} ${round(s.gain)} more damage than ${s.out}, but ${s.kept} of the ${s.of} ${s.who} use ${s.out} and only ${s.users} ${s.users === 1 ? "uses" : "use"} ${s.into}. So your ${s.out} stays: it likely does something the damage number can't show. Swap it yourself if all you want is the bigger number.`;

/** The gem list sorted by damage: what its top means. */
export function browseWhy(skill: string, found: (Scored & { by: number })[], of: number, who = "builds you watch"): string {
  const [a, b] = [...found].sort((x, y) => y.gain - x.gain);
  if (!a || a.gain <= TINY) return "";
  const proven = found.filter((x) => x.by && x.gain > TINY).sort((x, y) => y.gain - x.gain)[0];
  return join(
    `${a.name} adds the most to your ${skill}: ${round(a.gain)}${b && b.gain > TINY ? `, ahead of ${b.name} with ${round(b.gain)}` : ""}.`,
    !of ? "" : a.by ? agree(a.by, of, "use", who) : `None of the ${who} use it, so read what it does before you trust the number.${proven ? ` The best one they do use is ${proven.name} with ${round(proven.gain)}.` : ""}`,
    "Each is tried on top of what you have; in a full skill it has to replace a gem, so the real gain is smaller.",
  );
}

/** Why the numbers moved to another skill. */
export const mainWhy = (from: { name: string; damage: number } | null, to: { name: string; damage: number }) =>
  `${to.name} does ${Math.round(to.damage).toLocaleString()} damage a second${from ? ` and ${from.name} only ${Math.round(from.damage).toLocaleString()}` : ""}, so it is the skill worth improving. Everything after this is measured on it.`;

/** The supports builds run with a skill, by what they would do for yours. */
export function bestSupportWhy(skill: string, found: (Scored & { by: number })[], of: number): string {
  const [a, b] = [...found].sort((x, y) => y.gain - x.gain);
  if (!a) return "";
  if (a.gain <= TINY) return `None of the supports you lack here adds damage to your ${skill}. Builds use them for other things, such as speed, area or staying alive.`;
  return join(`Start with ${a.name}: it adds ${round(a.gain)} damage to your ${skill}, more than any other support here that you lack.`, b && b.gain > TINY ? `${b.name} is next with ${round(b.gain)}.` : "", of > 1 ? `${a.by} of the ${of} builds that run ${skill} use it.` : "", "A full skill has to give up a support for it, so the real gain is then smaller.");
}

export function spiritWhy(s: { name: string; damage: number; defence: number; left: number; users: number; of: number; uncut?: string }): string {
  return join(`You had spirit doing nothing, and ${s.name} turns it into ${sum(s) || "a small gain"}.`, `That leaves ${Math.round(s.left)} spirit.`, agree(s.users, s.of, "run"), s.uncut ? `You need an ${s.uncut}.` : "");
}
/** Why something popular was tried and not kept. */
export const spiritLeftOut = (s: { name: string; damage: number; defence: number; left: number }) => (s.left < 0 ? `It needs ${Math.round(-s.left)} more spirit than you have.` : `It gave ${sum(s) || "nothing your damage or toughness shows"}, too little to spend the spirit on.`);

/** An item against the one worn, and against the next best of those tried. */
export function itemWhy(p: { mine: string | null; best: string; moves: Moved[]; second?: { name: string; moves: Moved[] }; verdict: "better" | "even" | "worse"; needs?: string[] }): string {
  const say = (m: Moved[]) => list(m.slice(0, 3).map((x) => `${x.text} ${x.label.toLowerCase()}`));
  const [up, down] = [p.moves.filter((m) => m.good), p.moves.filter((m) => !m.good)];
  const own = p.mine ?? "an empty slot";
  if (p.verdict === "better") return join(`Keep ${own}.`, `The best of theirs, ${p.best}, would ${down.length ? `cost you ${say(down)}` : "do less for you"}${up.length ? ` for ${say(up)}` : ""}.`);
  const lead = p.verdict === "even" ? `${p.best} is about as good as ${own}, so this slot can wait.` : `${p.best} beats ${own}.`;
  return join(
    lead,
    up.length ? `It gives you ${say(up)}.` : "",
    down.length ? `You give up ${say(down)}.` : p.verdict === "worse" ? "You give up nothing the app measures." : "",
    p.verdict === "worse" && p.second ? `It comes before ${p.second.name}, which gives ${say(p.second.moves) || "no change"}.` : "",
    p.needs?.length ? `You can't wear it yet: it needs ${list(p.needs)}.` : "",
  );
}

/** Something that closes the gap to a goal. */
export function closerWhy(c: { text: string; adds: number; cost: number | null; moves?: Moved[] }, all: { text: string; adds: number; cost: number | null }[], gap: number, unit: string): string {
  const n = (v: number) => `${Math.round(v * 10) / 10}${unit}`;
  const reach = c.adds >= gap ? "It gets you there by itself." : `It covers ${Math.round((c.adds / gap) * 100)}% of what is missing.`;
  if (c.cost === null) {
    const down = (c.moves ?? []).filter((m) => !m.good).slice(0, 3);
    return join(reach, "It costs no passive points, only the item you wear there now.", down.length ? `On your build you would also lose ${list(down.map((m) => `${m.text.replace(/^-/, "")} ${m.label.toLowerCase()}`))}.` : "Nothing else the app measures gets worse.");
  }
  const rivals = all.filter((x) => x.cost !== null).sort((a, b) => b.adds / b.cost! - a.adds / a.cost!);
  const [first, second] = rivals;
  const each = c.adds / c.cost;
  const versus = first && first.text !== c.text ? `${first.text} gives more for each point (${n(first.adds / first.cost!)}), so start there.` : second ? `That is the most for each point nearby; ${second.text} gives ${n(second.adds / second.cost!)}.` : "";
  return join(reach, `You get ${n(each)} for each point.`, versus);
}

/** Why an item is on the must-have list. */
export const mustWhy = (m: { name: string; by: number; of: number; moves: Moved[] | null }) =>
  join(
    m.of ? `${m.by} of ${m.of} builds wear it at this point${m.by / m.of >= 0.5 ? ", so it is close to standard" : ""}.` : "You put this on your own list.",
    m.moves === null ? "" : m.moves.length ? `Tried on your build it gives ${list(m.moves.slice(0, 3).map((x) => `${x.text} ${x.label.toLowerCase()}`))}.` : "Tried on your build it changes none of the numbers the app measures.",
    m.moves?.length && m.moves.every((x) => !x.good) ? "So it isn't for you as you are now: those builds are built around it." : "",
  );
