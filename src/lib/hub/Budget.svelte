<script lang="ts">
  import GggSignIn from "$lib/components/GggSignIn.svelte";
  import { formatDateTime, formatNumber } from "$lib/i18n/format";
  import { gameLocale } from "$lib/state/game-locale.svelte";
  import { build } from "$lib/state/build.svelte";
  import Moves from "./Moves.svelte";
  import { prices, type Ask, type Price } from "./prices.svelte";
  import { card } from "./card.svelte";
  import { worth } from "./worth.svelte";

  /** What the items you lack sell for, next to what they would do for you. */
  let { wanted }: { wanted: Ask[] } = $props();
  let most = $state(Number(localStorage.getItem("pob-redux:hub-budget") ?? "") || null);
  const list = $derived(wanted.slice(0, 15));
  $effect(() => {
    void build.rev;
    void build.info?.generation;
    worth.want(list.map((a) => ({ name: a.name, slot: a.slot, text: () => a.raw })));
  });
  const ex = (p: Price | undefined) => (p && "exalted" in p ? p.exalted : null);
  const rows = $derived(
    list
      .map((a) => ({ ...a, price: prices.by[a.name], worth: worth.by[a.name] }))
      .sort((a, b) => {
        // Most gain for each orb first; what has no price yet keeps its place at the end.
        const value = (r: typeof a) => (ex(r.price) ? Math.max(0, r.worth?.score ?? 0) / Math.sqrt(ex(r.price)!) : -1);
        return value(b) - value(a);
      }),
  );
  const fits = (p: Price | undefined) => most === null || ex(p) === null || ex(p)! <= most;
  const known = $derived(rows.flatMap((r) => ex(r.price) ?? []));
  const sum = $derived(known.reduce((a, b) => a + b, 0));
  const n = (v: number) => formatNumber(v, { maximumFractionDigits: v < 10 ? 1 : 0 });
  function budget(v: string) {
    most = Number(v) > 0 ? Number(v) : null;
    localStorage.setItem("pob-redux:hub-budget", String(most ?? ""));
  }
</script>

<div class="bar">
  {#if !prices.allowed}<span class="dim">Prices come from the official trade site, which asks for your Path of Exile sign-in.</span><GggSignIn again />
  {:else if prices.step}<span>{prices.wait ? `The trade site asked to wait ${prices.wait} s` : `Looking up ${prices.step}`}</span><button class="btn sm" onclick={prices.stop}>Stop</button>
  {:else}<button class="btn sm primary" disabled={!list.length} onclick={() => prices.load(list, known.length === list.length)}>{known.length ? "Update prices" : "Look up prices"}</button>{/if}
  <label>I can spend <input class="input num" type="number" min="0" value={most} placeholder="any" onchange={(e) => budget(e.currentTarget.value)} /> exalted each</label>
  {#if known.length}<b>{n(sum)} exalted for the {known.length === 1 ? "1 item" : `${known.length} items`} with a price</b>{/if}
</div>
{#if prices.error}<p class="down" role="alert">{prices.error}</p>{/if}
{#each rows as r (r.name)}
  <div class={["row", { far: !fits(r.price) }]}>
    <button class="item link" onclick={() => card.open({ name: r.name, base: /^Rarity: \w+\n(?:.+\n)(.+)/.exec(r.raw)?.[1] ?? null, unique: /^Rarity: UNIQUE/.test(r.raw), slot: r.slot, text: r.raw })}>{r.name}</button>
    <span class="num">{#if !r.price}<small>No price yet</small>{:else if "none" in r.price}<small>Nobody sells one now</small>{:else}<span title={`Cheapest listing, read ${formatDateTime(r.price.at, { dateStyle: "medium", timeStyle: "short" })} in ${r.price.league}`}>{n(r.price.amount)} {gameLocale.base(r.price.currency)}</span>{#if r.price.exalted !== null && r.price.currency !== "exalted"} <small>about {n(r.price.exalted)} exalted</small>{/if}{/if}</span>
    <span>{#if r.worth}<Moves list={r.worth.moves} most={3} />{/if}</span>
  </div>
{:else}<p class="dim">You have every item here, or nothing is on your endgame list yet.</p>{/each}

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    margin-bottom: 8px;
  }
  label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .input {
    width: 76px;
  }
  .row {
    display: grid;
    grid-template-columns: minmax(150px, 1fr) minmax(150px, 1fr) 2fr;
    align-items: center;
    gap: 4px 12px;
    min-height: 30px;
    border-bottom: 1px solid var(--line-0);
  }
  .far {
    opacity: 0.45;
  }
  small {
    color: var(--fg-3);
    font-size: var(--fs-xs);
  }
  p {
    margin: 6px 0;
  }
  .down {
    color: var(--bad);
  }
</style>
