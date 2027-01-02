<script lang="ts">
  import { card } from "./card.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { formatDate, formatNumber } from "$lib/i18n/format";
  import { stripPobText } from "$lib/pobtext";
  import { build } from "$lib/state/build.svelte";
  import { ggg } from "$lib/state/ggg.svelte";
  import { overviewData as data } from "$lib/overview/data.svelte";
  import { bench, inside, lead, nameOf } from "./bench.svelte";
  import { enhance } from "./enhance.svelte";
  import GemChip from "./GemChip.svelte";
  import { hub } from "./hub.svelte";
  import { versions } from "./numbers.svelte";
  import { overlays } from "$lib/state/overlays.svelte";
  import { itemDrag } from "$lib/item-drag.svelte";

  data.use("gear");
  const c = $derived(hub.character!);
  let clock = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => !document.hidden && (clock = Date.now()), 60_000);
    return () => clearInterval(t);
  });
  const ago = $derived.by(() => {
    const min = Math.max(0, Math.round((clock - c.syncedAt) / 60_000));
    return min < 1 ? "just now" : min < 60 ? `${min} min ago` : formatDate(c.syncedAt);
  });
  $effect(() => {
    if (!hub.busy && !enhance.step) void versions.loadCharacter();
  });
  const live = $derived(versions.character);
  const stat = (key: string) => formatNumber((live?.stats as Record<string, number> | undefined)?.[key] || (c.stats.find((s) => s.stat === key)?.value ?? 0), { maximumFractionDigits: 0 });
  const RES = [["Fire", "FireResist", "--c-fire"], ["Cold", "ColdResist", "--c-cold"], ["Lightning", "LightningResist", "--c-lightning"], ["Chaos", "ChaosResist", "--c-chaos"]] as const;

  // What stands between the character and the open build, so it can be followed in the game.
  const planning = $derived(!hub.inGame && !!hub.plan);
  const sameTree = $derived(c.treeVersion === build.tree?.treeVersion);
  const taken = $derived(new Set(c.nodes));
  const want = $derived(new Set(build.tree?.allocatedNodes ?? []));
  const nameOfNode = (id: number) => hub.model?.nodes.get(id);
  const named = (ids: number[]) => ids.map(nameOfNode).filter((n) => n && (n.kind === "notable" || n.kind === "keystone")).map((n) => n!.name);
  const counted = (id: number) => !["classStart", "ascStart"].includes(nameOfNode(id)?.kind ?? "");
  const toTake = $derived(sameTree ? [...want].filter((id) => !taken.has(id) && counted(id)) : []);
  const toGive = $derived(sameTree ? [...taken].filter((id) => !want.has(id) && counted(id)) : []);
  const gems = $derived.by(() => {
    const now = new Map(c.skills.map((s) => [s.name, new Set(s.links)]));
    return bench.groups.filter((g) => !g.source && g.enabled).flatMap((g) => {
      const name = nameOf(lead(g));
      const had = now.get(name);
      const links = inside(g).map(nameOf).filter((l) => !had?.has(l));
      return !had || links.length ? [{ name, isNew: !had, links }] : [];
    });
  });
  const spirit = (s: { name: string }) => hub.facts[s.name]?.kind === "spirit";
  const kinds = $derived([
    { title: "Skill gems", list: hub.inOrder(c.skills.filter((s) => !spirit(s)), (s) => s.name) },
    { title: "Spirit gems", list: hub.inOrder(c.skills.filter(spirit), (s) => s.name) },
  ].filter((k) => k.list.length));
  const drag = $derived(itemDrag.current);
  /** Which edge the moved skill would land on. */
  const edge = (names: string[], name: string) => (drag?.over !== `order:${name}` || drag.from === drag.over ? "" : names.indexOf(drag.from?.slice(6) ?? "") < names.indexOf(name) ? "below" : "above");
  const worn = $derived(new Set(c.items.map((i) => i.name)));
  const gear = $derived(data.slots.flatMap((s) => {
    const item = data.items.find((i) => i.id === s.itemId);
    const name = item && stripPobText(item.name);
    return name && s.shown && !worn.has(name) ? [{ slot: s.label ?? s.slot, name }] : [];
  }));
  const left = $derived(toTake.length + toGive.length + gems.length + gear.length);
</script>

{#if !hub.liveOpen}
  <button class="folded" title="Show your character as it is in the game" onclick={() => hub.setLive(true)}><Icon name="caret-left" size={12} /><span>In game now</span></button>
{:else}
  <aside class="now" aria-label="In game now">
    <header>
      <div class="title"><b>In game now</b><small>{c.name}, level {c.level}. Read {ago}</small></div>
      <button class="btn sm ghost icon" title="Read it from the game now. It also happens by itself while the app is open." aria-label="Update from the game" disabled={!!hub.busy || !ggg.account} onclick={() => hub.sync(c.name)}><Icon name="arrows-clockwise" size={13} /></button>
      <button class="btn sm ghost icon" title="Fold away" aria-label="Fold In game now away" onclick={() => hub.setLive(false)}><Icon name="caret-right" size={13} /></button>
    </header>

    <div class="tiles-of-numbers">
      <div style:--tone="var(--brand)"><small>Damage</small><b class="num">{stat("CombinedDPS")}</b></div>
      <div style:--tone="var(--c-physical)"><small>Toughness</small><b class="num">{stat("TotalEHP")}</b></div>
      <div style:--tone="var(--c-life)"><small>Life</small><b class="num">{stat("Life")}</b></div>
    </div>
    {#if live?.panel}<p class="dim" title="No enemy armour or resistances, the way the skill panel in the game counts. If the game says something far off, the app is missing something.">{c.mainSkill ?? "Your main skill"} in the game's skill panel: about <b class="num">{formatNumber(live.panel, { maximumFractionDigits: 0 })}</b></p>{/if}
    <div class="numbers">{#each RES as [label, key, colour] (key)}<div><small>{label}</small><b class="num res" style:color={`var(${colour})`}>{stat(key)}%</b></div>{/each}</div>
    <button class="btn sm" disabled={!!hub.busy || !!enhance.step} title={`Makes an AI version from your character as it is now${hub.base ? ` and puts it under ${hub.base.name}` : ""}`} onclick={() => enhance.improveNow()}>Improve what I have now</button>
    <button class={["btn sm", { on: overlays.isOpen("next") }]} aria-pressed={overlays.isOpen("next")} title="A small window that stays over the game and says what to do next. The game has to run in a window or borderless." onclick={() => (overlays.isOpen("next") ? overlays.close("next") : overlays.open("next"))}>{overlays.isOpen("next") ? "Close the small window" : "Show my next step over the game"}</button>

    {#if planning}
      <section>
        <h4>{left ? `Left to do for ${(hub.plan && hub.fullName(hub.plan)) || "my build"}` : `You have all of ${(hub.plan && hub.fullName(hub.plan)) || "my build"}`}</h4>
        {#if !sameTree}<p class="dim">Your build is on another patch's tree, so passives can't be compared.</p>{/if}
        {#if toTake.length}<p><b>{toTake.length}</b> {toTake.length === 1 ? "passive" : "passives"} to take{named(toTake).length ? `: ${named(toTake).slice(0, 4).join(", ")}${named(toTake).length > 4 ? ` and ${named(toTake).length - 4} more` : ""}` : ""}</p>{/if}
        {#if toGive.length}<p><b>{toGive.length}</b> {toGive.length === 1 ? "passive" : "passives"} you have {toGive.length === 1 ? "is" : "are"} not in it</p>{/if}
        {#each gems as g (g.name)}<p>{g.isNew ? "Get" : "Socket into"} <b>{g.name}</b>{g.links.length ? `${g.isNew ? " with" : ":"} ${g.links.join(", ")}` : ""}</p>{/each}
        {#each gear as g (g.slot)}<p>{g.slot}: <b>{g.name}</b></p>{/each}
      </section>
    {/if}

    {#if build.view === "skills"}
      <section>
        {#each kinds as k (k.title)}
        {const names = $derived(k.list.map((s) => s.name))}
        <h4>{k.title}</h4>
        {#each k.list as s (s.name)}
          {const open = $derived(c.sockets?.[s.name])}
          <div class={["skill", edge(names, s.name)]} data-drop-slot={bench.spot(drag, s.name)}>
            <div class="grab" role="group" aria-label={s.name} title="Drag to put it where you like" onpointerdown={(e) => bench.dragSkill(e, s.name, names)}><GemChip name={s.name} /></div>
            {#if open}<small>{s.links.length} of {open} open sockets used</small>{/if}
            <div class="links">{#each s.links as l (l)}<GemChip name={l} size="sm" />{/each}</div>
          </div>
        {/each}
        {/each}
      </section>
    {:else if build.view === "items"}
      <section>
        <h4>Gear</h4>
        {#each c.items as i (i.slot)}<div class="item"><small>{i.slot}</small><button class={["link", i.rarity.toLowerCase()]} onclick={() => card.open({ name: stripPobText(i.name).split(",")[0]!, base: i.base || null, unique: /UNIQUE|RELIC/.test(i.rarity), slot: i.slot, text: i.text })}>{i.name.split(",")[0]}</button></div>{/each}
      </section>
    {:else}
      <p class="dim">{c.nodes.length} passives active in the game, free and starting ones included.</p>
    {/if}
  </aside>
{/if}

<style>
  .tiles-of-numbers b {
    font-size: var(--fs-lg);
  }
  .now {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 264px;
    padding: 12px;
    overflow-y: auto;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
    background: var(--bg-1);
    font-size: var(--fs-sm);
  }
  .now > :global(*) {
    flex-shrink: 0;
  }
  .folded {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 6px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
    background: var(--bg-1);
    color: var(--fg-2);
    font: inherit;
    font-size: var(--fs-sm);
    writing-mode: vertical-rl;
    cursor: var(--cursor-pointer, pointer);
  }
  .folded:hover {
    color: var(--fg-0);
  }
  header {
    display: flex;
    align-items: flex-start;
    gap: 4px;
  }
  .title {
    flex: 1;
    min-width: 0;
  }
  small {
    display: block;
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  h4,
  p {
    margin: 0;
  }
  p {
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .numbers {
    display: flex;
    justify-content: space-between;
  }
  .numbers b {
    font-size: var(--fs-md);
  }
  .now > .btn {
    justify-content: center;
  }
  .numbers .res {
    font-size: var(--fs-sm);
  }
  .grab {
    cursor: grab;
  }
  .above {
    box-shadow: 0 -3px 0 var(--focus);
  }
  .below {
    box-shadow: 0 3px 0 var(--focus);
  }
  .skill {
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line-0);
  }
  .links {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-left: 12px;
  }
  .item small {
    line-height: 1.2;
  }
  .unique {
    color: var(--c-unique);
  }
  .rare {
    color: var(--c-rare);
  }
  .magic {
    color: var(--c-magic);
  }
</style>
