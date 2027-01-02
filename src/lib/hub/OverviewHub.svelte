<script lang="ts">
  import EquipmentGrid from "$lib/components/EquipmentGrid.svelte";
  import { engine } from "$lib/engine.svelte";
  import { formatNumber } from "$lib/i18n/format";
  import { overviewData as data } from "$lib/overview/data.svelte";
  import { build } from "$lib/state/build.svelte";
  import { game } from "$lib/state/game.svelte";
  import { goTo } from "$lib/state/tabs.svelte";
  import GemChip from "./GemChip.svelte";
  import Goals from "./Goals.svelte";
  import History from "./History.svelte";
  import ComingUp from "./ComingUp.svelte";
  import { hub } from "./hub.svelte";
  import MainSkill from "./MainSkill.svelte";
  import Measured from "./Measured.svelte";
  import MiniTree from "./MiniTree.svelte";
  import MustHave from "./MustHave.svelte";
  import NextPicks from "./NextPicks.svelte";
  import Standing from "./Standing.svelte";
  import { card } from "./card.svelte";
  import { stripPobText } from "$lib/pobtext";
  import { tip } from "./tip.svelte";
  import BuildNotes from "./BuildNotes.svelte";
  import Fight from "./Fight.svelte";
  import { lead, nameOf } from "./bench.svelte";

  data.use("stats", "gear", "summary");
  const n = (v: number) => formatNumber(v, { maximumFractionDigits: 0 });
  const groups = $derived((build.skills?.socketGroups ?? []).filter((g) => g.enabled && !g.mercenary && g.duplicateOf === undefined && g.gems.some((x) => !x.support && hub.facts[x.nameSpec ?? ""])).sort((a, b) => Number(b.isMainSkill) - Number(a.isMainSkill)));
  const gems = $derived(hub.inOrder(groups, (g) => nameOf(lead(g))));
  const resists = $derived([
    ["Fire", "FireResist", "--c-fire"],
    ["Cold", "ColdResist", "--c-cold"],
    ["Lightning", "LightningResist", "--c-lightning"],
    ["Chaos", "ChaosResist", "--c-chaos"],
  ] as const);
  const spare = $derived(hub.spare);
  const todo = $derived.by(() => {
    const out: { text: string; why: string; view: "tree" | "skills" | "items" }[] = [];
    if (!spare) return out;
    if (spare.main > 0) out.push({ text: `${spare.main} passive ${spare.main === 1 ? "point" : "points"} to spend`, why: "Points you already earned and get nothing for yet. The best places for them are in the list below.", view: "tree" });
    if (spare.ascendancy) out.push({ text: `${spare.ascendancy} ascendancy points to spend`, why: "These are worth more than normal passives, so they come first.", view: "tree" });
    const low = resists.filter(([, k]) => k !== "ChaosResist" && data.n(k) < 75);
    if (low.length) out.push({ text: `${low.map(([l, k]) => `${l} ${n(data.n(k))}%`).join(", ")} ${low.length > 1 ? "are" : "is"} under the 75% cap`, why: `${low[0]![0]} hits you ${n(((100 - data.n(low[0]![1])) / 25) * 100 - 100)}% harder than it would at the cap. Gear is the cheapest way to fix that, and Goals below finds what helps.`, view: "items" });
    const main = groups.find((g) => g.isMainSkill);
    if (main && main.gems.filter((x) => x.support).length < 3) out.push({ text: `Your main skill has only ${main.gems.filter((x) => x.support).length} supports`, why: "Each support multiplies the skill's damage instead of adding to it, so an empty socket on this skill costs more than anywhere else.", view: "skills" });
    if ((hub.now.SpiritUnreserved ?? 0) >= 30) out.push({ text: `${n(hub.now.SpiritUnreserved!)} spirit unused`, why: "Spirit only does something while a spirit gem holds it. Another aura or buff would cost you nothing.", view: "skills" });
    return out;
  });

  function showItem(id: number | null) {
    const item = data.items.find((i) => i.id === id);
    if (!item) return goTo("items");
    void card.open({ name: stripPobText(item.title ?? item.name).split(",")[0]!, base: item.baseName ?? null, unique: item.rarity === "UNIQUE", slot: data.slots.find((x) => x.itemId === id)?.slot, itemId: item.id });
  }
</script>

<div class="page hubpage">
  <header>
    <div>
      <h1>{hub.inGame ? hub.character?.name : (hub.plan ? hub.fullName(hub.plan) : build.info?.name)}</h1>
      <p class="dim">{build.info?.ascendClassName && build.info.ascendClassName !== "None" ? build.info.ascendClassName : build.info?.className}, level {build.info?.level}{hub.inGame ? ", as in the game now" : ""}</p>
    </div>
    <button class="btn sm ghost" onclick={() => hub.setAdvanced("overview", true)}>PoB detailed overview</button>
  </header>

  <div class="tiles-of-numbers">
    <div class="stat big" style:--tone="var(--brand)"><small title={data.headline.label}>Damage</small><b class="num">{n(data.headline.value)}</b></div>
    <div class="stat big" style:--tone="var(--c-physical)"><small title="Effective hit pool: how much damage it takes to kill you">Toughness</small><b class="num">{n(data.n("TotalEHP"))}</b></div>
    <div class="stat" style:--tone="var(--c-life)"><small>Life</small><b class="num">{n(data.n("Life"))}</b></div>
    <div class="stat" style:--tone="var(--c-es)"><small>Energy shield</small><b class="num">{n(data.n("EnergyShield"))}</b></div>
    <div class="stat" style:--tone="var(--c-mana)"><small>Mana</small><b class="num">{n(data.n("Mana"))}</b></div>
    <div class="stat" style:--tone="var(--c-spirit)"><small>Spirit</small><b class="num">{n(data.n("Spirit"))}</b></div>
    {#each resists as [label, key, colour] (key)}<div class="stat" style:--tone={`var(${colour})`}><small>{label}</small><b class="num" style:color={`var(${colour})`}>{n(data.n(key))}%</b></div>{/each}
  </div>
  <MainSkill />
  <Measured change={false} />
  <Standing items={data.items} />

  <div class="cols">
    <div class="col">
    <section>
      <h2>Up next</h2>
      {#each todo as t (t.text)}<button class="todo" onclick={() => goTo(t.view)}><b>{t.text}</b><small>{t.why}</small></button>{/each}
      <NextPicks most={4} />
      <ComingUp />
    </section>
    <section>
      <h2>What you fight</h2>
      <p class="dim">Damage and toughness depend on who you fight and what is going on. Set it to what you do now, and everything is measured that way.</p>
      <Fight />
    </section>
    <section>
      <h2>Goals</h2>
      <Goals />
    </section>
    <section>
      <div class="h"><h2>Skill tree</h2><button class="btn sm ghost" onclick={() => goTo("tree")}>Open</button></div>
      <div class="tree"><MiniTree /></div>
    </section>
    </div>
    <div class="col">
    <section>
      <div class="h"><h2>Gear</h2><button class="btn sm ghost" onclick={() => goTo("items")}>Open</button></div>
      <EquipmentGrid slots={data.slots} items={data.items} game={game.current} groups={build.skills?.socketGroups ?? []} selectedItem={null} legend={false} framed weaponSet={data.weaponSet} weaponSetCount={data.weaponSetCount} weaponSetDisabled={build.busy > 0} onweaponset={(s) => void data.swapWeaponSet(s)}
        onselect={(id) => showItem(id)} onitemhover={(e, id, slot) => tip.show(e as MouseEvent, () => engine.itemTooltip({ itemId: id, slotName: slot }))} ongemhover={(e, g, i) => tip.show(e as MouseEvent, () => engine.gemTooltip(g, i))} onleave={tip.hide} />
    </section>
    <section>
      <div class="h"><h2>Must have at your level</h2><button class="btn sm ghost" onclick={() => goTo("items")}>All levels</button></div>
      <MustHave now />
    </section>
    </div>
    <div class="col">
    <section>
      <div class="h"><h2>Gems</h2><button class="btn sm ghost" onclick={() => goTo("skills")}>Open</button></div>
      {#each gems as g (g.index)}
        <div class="group">
          {#each g.gems as x (x.index)}<GemChip name={x.nameSpec ?? x.name ?? ""} size={x.support ? "sm" : "md"} dim={!x.enabled} hover={(e) => tip.show(e, () => engine.gemTooltip(g.index, x.index))}>{#if !x.support}<small>level {x.level}{g.isMainSkill ? ", main" : ""}</small>{/if}</GemChip>{/each}
        </div>
      {:else}<p class="dim">No skill gems yet.</p>{/each}
    </section>
    <section>
      <h2>Notes</h2>
      <BuildNotes />
    </section>
    {#if hub.character}
      <section>
        <h2>What changed on {hub.character.name}</h2>
        <History />
      </section>
    {/if}
    </div>
  </div>
</div>

<style>
  .page {
    flex: 1;
    min-height: 0;
    padding: 16px;
    overflow-y: auto;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
    font-size: var(--fs-sm);
  }
  header,
  .h {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  h1,
  h2,
  p {
    margin: 0;
  }
  h1 {
    font-size: var(--fs-xl, 22px);
  }
  h2 {
    font-size: var(--fs-md);
  }
  .stat small {
    display: block;
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  .stat b {
    font-size: var(--fs-lg);
  }
  .stat.big b {
    font-size: 28px;
  }
  .col {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }
  .cols {
    display: grid;
    margin-top: 14px;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
    gap: 12px;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 14px;
    border: 1px solid var(--line-1);
    border-radius: var(--r-2);
    background: var(--bg-1);
  }
  .tree {
    position: relative;
    display: flex;
    height: 380px;
    border-radius: var(--r-1);
    overflow: hidden;
  }
  .group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 14px;
    padding: 8px 0;
    border-bottom: 1px solid var(--line-0);
  }
  .group > :global(:first-child) {
    flex-basis: 100%;
  }
  .todo {
    padding: 7px 10px;
    border: 0;
    border-left: 3px solid var(--warn);
    border-radius: 3px;
    background: var(--bg-2);
    color: var(--fg-0);
    font: inherit;
    text-align: left;
    cursor: var(--cursor-pointer, pointer);
  }
  .todo small {
    display: block;
    color: var(--fg-2);
    font-size: var(--fs-xs);
    line-height: 1.45;
  }
  .todo:hover {
    background: var(--bg-hover);
  }
</style>
