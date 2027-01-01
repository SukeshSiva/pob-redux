<script lang="ts">
  import { overviewData as data } from "$lib/overview/data.svelte";
  import { stripPobText } from "$lib/pobtext";
  import { bench, inside, lead, nameOf } from "./bench.svelte";
  import { check, SAYS } from "./check.svelte";
  import { hub } from "./hub.svelte";
  import { STEP_KEY, type StepNote } from "./step-note";
  import { todos } from "./todo";

  /** Keeps the small window over the game current: it is a window of its own and only reads what is written here. */
  data.use("gear");
  const c = $derived(hub.character);
  const list = $derived.by(() => {
    if (!c || hub.inGame || !hub.plan) return [];
    const had = new Map(c.skills.map((s) => [s.name, new Set(s.links)]));
    const worn = new Set(c.items.map((i) => i.name));
    return todos({
      guide: c.treeVersion === hub.model?.version ? hub.guide() : [],
      nodes: hub.model?.nodes ?? null,
      taken: new Set(c.nodes),
      gems: bench.groups.filter((g) => !g.source && g.enabled).map((g) => {
        const name = nameOf(lead(g));
        return { name, isNew: !had.has(name), links: inside(g).map(nameOf).filter((l) => !had.get(name)?.has(l)) };
      }),
      gear: data.slots.flatMap((s) => {
        const item = data.items.find((i) => i.id === s.itemId);
        const name = item && stripPobText(item.name);
        return name && s.shown && !worn.has(name) ? [{ slot: s.label ?? s.slot, name }] : [];
      }),
      gemLevel: (name) => hub.facts[name]?.level ?? 1,
    });
  });
  $effect(() => {
    const r = check.last;
    const note: StepNote = {
      plan: hub.inGame ? null : (hub.base?.name ?? null),
      level: c?.level ?? null,
      left: list.length,
      steps: list.slice(0, 4).map((t) => ({ text: t.text, level: t.level })),
      check: r && { name: r.name, says: SAYS[r.verdict], verdict: r.verdict, text: r.moves.slice(0, 3).map((m) => `${m.text} ${m.label}`).join(", "), fit: r.of ? `${r.have} of ${r.of} wanted affixes` : "" },
    };
    localStorage.setItem(STEP_KEY, JSON.stringify(note));
  });
</script>
