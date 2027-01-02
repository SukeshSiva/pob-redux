<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { formatNumber } from "$lib/i18n/format";
  import { build } from "$lib/state/build.svelte";
  import { enhance, GOALS, STAGES, type Kind, type Reason } from "./enhance.svelte";
  import { hub, same, type Numbers } from "./hub.svelte";
  import Moves from "./Moves.svelte";
  import { gemArt } from "./tip.svelte";
  import Why from "./Why.svelte";

  /** Your version and the AI versions made from it: switch between them, make another, and see what each one did. */
  const r = $derived(enhance.report);
  const n = (v: number) => formatNumber(v, { maximumFractionDigits: 0 });
  const at = $derived(STAGES.findIndex((s) => s.kind === enhance.stage));
  const SCORES: { stat: keyof Numbers; name: string }[] = [{ stat: "CombinedDPS", name: "Damage" }, { stat: "TotalEHP", name: "Toughness" }, { stat: "Life", name: "Life" }];
  const scores = $derived(
    SCORES.flatMap(({ stat, name }) => {
      const [a, b] = [r?.start?.[stat] ?? 0, r?.end?.[stat] ?? 0];
      return a || b ? [{ name, a, b, gain: a ? ((b - a) / a) * 100 : null, top: Math.max(a, b) }] : [];
    }),
  );
  const TITLES: Record<Kind, string> = { aim: "Main skill", support: "Support gems", spirit: "Spirit gems", passive: "Passives" };
  const groups = $derived(STAGES.map((s) => ({ kind: s.kind, list: (r?.reasons ?? []).filter((x) => (x.kind ?? guess(x)) === s.kind) })).filter((g) => g.list.length));
  // Reports from before each change said what kind it is.
  const guess = (x: Reason): Kind => (x.what.startsWith("Took ") ? "passive" : x.what.startsWith("Added ") ? "spirit" : x.what.startsWith("Measured ") ? "aim" : "support");
  $effect.pre(() => gemArt.want([...(r?.reasons ?? []), ...(r?.left ?? []), ...enhance.kept].flatMap((x) => [x.gem, "was" in x ? x.was : undefined]).filter((x): x is string => !!x)));
</script>

{#snippet art(name: string | undefined)}{#if name && gemArt.urls[name]}<img src={gemArt.urls[name]} alt="" />{/if}{/snippet}

{#if hub.base}
  {const base = $derived(hub.base)}
  <section class="ai">
    <h4><Icon name="star" size={13} /> Versions of {base.name}</h4>
    <div class="tabs" role="group" aria-label="Which version is open">
      <button class={{ on: !hub.enhanced }} aria-pressed={!hub.enhanced} disabled={!!enhance.step || !!hub.busy} onclick={() => enhance.show(base)}>Yours</button>
      {#each hub.ais as a (a.path)}<button class={["made", { on: same(a.path, hub.file) }]} aria-pressed={same(a.path, hub.file)} disabled={!!enhance.step || !!hub.busy} onclick={() => enhance.show(a)}>{hub.titleOf(a)}</button>{/each}
    </div>

    {#if enhance.step}
      <div class="card" aria-live="polite">
        <b>Working on a better version</b>
        <ol>
          {#each STAGES as s, i (s.kind)}
            <li class={{ past: i < at, now: i === at }}>
              <span class="dot">{#if i < at}<Icon name="check" size={11} />{:else}{i + 1}{/if}</span>
              <span class="what">{s.name}{#if i === at}<small>{enhance.step}</small><i class="bar"><i style:width="{Math.round((enhance.part ?? 0.05) * 100)}%"></i></i>{/if}</span>
            </li>
          {/each}
        </ol>
        {#each enhance.kept.filter((x) => x.moves.length) as x (x.what)}<div class="kept">{@render art(x.gem)}<span>{x.what}<Moves list={x.moves} most={2} /></span></div>{/each}
        <button class="btn sm" onclick={enhance.stop}>Stop and keep this much</button>
      </div>
    {:else if hub.enhanced && r}
      <div class="card">
        <p class="dim">Started from {r.level ? `your level ${r.level} character` : r.from}{r.skill ? `. Damage is measured on ${r.skill}` : ""}.{r.goal && r.goal !== "both" ? ` It went for ${r.goal === "damage" ? "damage" : "toughness"} only.` : ""}{r.stopped ? " Stopped early." : ""}</p>
        {#each scores as s (s.name)}
          <div class="score">
            <span>{s.name}</span><span class="num">{n(s.a)} <span class="dim">to</span> <b>{n(s.b)}</b></span>
            <b class={["num", "gain", s.gain === null || Math.abs(s.gain) < 0.05 ? "dim" : s.gain > 0 ? "up" : "down"]}>{s.gain === null ? "new" : Math.abs(s.gain) < 0.05 ? "same" : `${s.gain > 0 ? "+" : ""}${formatNumber(s.gain, { maximumFractionDigits: Math.abs(s.gain) < 10 ? 1 : 0 })}%`}</b>
            <i class="bar was"><i style:width="{(s.a / s.top) * 100}%"></i></i>
            <i class={["bar", { worse: s.b < s.a }]}><i style:width="{(s.b / s.top) * 100}%"></i></i>
          </div>
        {:else}<Moves list={r.total} />{/each}
        {#if !r.reasons.some((x) => x.moves.length)}<p>{r.goal && r.goal !== "both" ? `Nothing your free points, spirit and sockets can pay for raises your ${r.goal === "damage" ? "damage" : "toughness"} by these builds. What was tried is listed below.` : "Nothing tested better than what you have. That is good news: with these builds to go by, your version holds up."}</p>{/if}
      </div>
      {#each groups as g (g.kind)}
        <h5>{TITLES[g.kind]} <small>{g.list.length}</small></h5>
        {#each g.list as x, i (i)}
          <article>
            {#if x.was}
              <div class="swap"><span class="out">{@render art(x.was)}{x.was}</span><Icon name="caret-right" size={12} /><span class="in">{@render art(x.gem)}{x.gem}</span></div>
            {:else}<div class="swap"><span class="in">{@render art(x.gem)}{x.what}</span></div>{/if}
            {#if x.moves.length}<Moves list={x.moves} most={3} />{/if}
            <p>{x.why}</p>
          </article>
        {/each}
      {/each}
      {#if r.left?.length}
        <details>
          <summary>Tried and left out ({r.left.length})</summary>
          {#each r.left as x, i (i)}<article><div class="swap"><span class="in">{@render art(x.gem)}{x.what}</span></div><Why text={x.why} ask="Why not?" open={i === 0} /></article>{/each}
        </details>
      {/if}
      {#if enhance.stale}<p class="warn">{base.name} changed since this was made. Make a new one to take that in.</p>{/if}
    {:else if !hub.enhanced}
      <details class="card" open={!hub.ais.length}>
        <summary><b>{hub.ais.length ? "What an AI version does" : `Let the app improve ${base.name}`}</b></summary>
        <ol>{#each STAGES as s, i (s.kind)}<li><span class="dot">{i + 1}</span><span class="what">{s.name}<small>{s.about}</small></span></li>{/each}</ol>
        <p class="dim">It works on a copy. {base.name} stays as it is, and so do your gear and the points you spent.</p>
      </details>
    {/if}

    {#if !enhance.step}
      <div class="goal">
        <span>Go for</span>
        <div class="seg" role="group" aria-label="What the AI version should go for">{#each GOALS as g (g.goal)}<button class={{ on: enhance.goal === g.goal }} aria-pressed={enhance.goal === g.goal} title={g.about} onclick={() => enhance.setGoal(g.goal)}>{g.name}</button>{/each}</div>
        <small>{GOALS.find((g) => g.goal === enhance.goal)!.about}. {hub.gearOf.length && hub.watch ? `Goes by the ${hub.gearOf.length} ${hub.gearOf.length === 1 ? "build" : "builds"} you have ticked.` : "Tick some builds on your watchlist first, so it has something to go by."}</small>
      </div>
      <div class="actions">
        <button class="btn make" disabled={!!hub.busy || build.busy > 0} onclick={() => enhance.make()}><Icon name="star" size={13} /> {hub.ais.length ? `Make another from ${base.name}` : "Make an AI version"}</button>
        {#if hub.enhanced}<button class="btn sm ghost" onclick={() => hub.ask("Look at the open build and suggest the next improvements for its passives, gems and gear. Explain each one before you change anything.")}>Ask the assistant to go further</button>{/if}
      </div>
    {/if}
  </section>
{/if}

<style>
  .goal {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 10px;
  }
  .goal small {
    flex: 1 1 100%;
    color: var(--fg-3);
    line-height: 1.5;
  }
  .seg {
    display: inline-flex;
    border: 1px solid var(--line-1);
  }
  .seg button {
    padding: 3px 10px;
    border: 0;
    background: transparent;
    color: var(--fg-2);
    font: inherit;
    cursor: var(--cursor-pointer, pointer);
  }
  .ai {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  h4,
  h5 {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    font-size: var(--fs-md);
  }
  h4 > :global(svg) {
    color: var(--ai);
  }
  h5 {
    margin-top: 4px;
    font-size: var(--fs-sm);
  }
  p {
    margin: 0;
    font-size: var(--fs-sm);
    line-height: 1.5;
  }
  small {
    color: var(--fg-2);
    font-size: var(--fs-xs);
    font-weight: 400;
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .tabs button {
    padding: 5px 12px;
    border: 1px solid var(--line-2);
    border-radius: 14px;
    background: transparent;
    color: var(--fg-1);
    font: inherit;
    font-size: var(--fs-sm);
    cursor: var(--cursor-pointer, pointer);
  }
  .tabs button:hover:not(:disabled) {
    color: var(--fg-0);
  }
  .tabs .on {
    border-color: var(--focus);
    background: color-mix(in oklab, var(--focus) 18%, transparent);
    color: var(--fg-0);
    font-weight: 600;
  }
  .tabs .made.on {
    border-color: var(--ai);
    background: color-mix(in oklab, var(--ai) 20%, transparent);
  }
  .card,
  article {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    border: 1px solid color-mix(in oklab, var(--ai) 35%, var(--line-1));
    border-radius: var(--r-2);
    background: color-mix(in oklab, var(--ai) 7%, var(--bg-2));
  }
  article {
    gap: 6px;
    border-color: var(--line-1);
    background: var(--bg-2);
  }
  ol {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    gap: 10px;
    font-size: var(--fs-sm);
  }
  .dot {
    display: grid;
    flex: none;
    place-items: center;
    width: 22px;
    height: 22px;
    border: 1px solid var(--line-2);
    border-radius: 50%;
    color: var(--fg-2);
    font-size: var(--fs-xs);
  }
  .now .dot {
    border-color: var(--ai);
    color: var(--fg-0);
  }
  .now .what {
    color: var(--fg-0);
    font-weight: 600;
  }
  .past .dot {
    border-color: var(--ok);
    color: var(--ok);
  }
  .what {
    flex: 1;
    min-width: 0;
    padding-top: 1px;
  }
  .what small {
    display: block;
    line-height: 1.4;
  }
  .bar {
    display: block;
    height: 6px;
    margin-top: 6px;
    overflow: hidden;
    border-radius: 3px;
    background: var(--bg-active);
  }
  .bar i {
    display: block;
    height: 100%;
    border-radius: 3px;
    background: var(--ai);
    transition: width 200ms;
  }
  .kept {
    display: flex;
    gap: 8px;
    font-size: var(--fs-sm);
  }
  .kept span {
    min-width: 0;
  }
  .score {
    display: grid;
    grid-template-columns: 1fr auto 52px;
    align-items: baseline;
    gap: 0 10px;
    font-size: var(--fs-sm);
  }
  .score .bar {
    grid-column: 1 / -1;
    margin-top: 4px;
  }
  .score .bar i {
    background: var(--ok);
  }
  .score .was i {
    background: var(--fg-4);
  }
  .score .worse i {
    background: var(--bad);
  }
  .gain {
    text-align: right;
  }
  .up {
    color: var(--ok);
  }
  .down {
    color: var(--bad);
  }
  .swap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: var(--fs-sm);
  }
  .swap span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .out {
    color: var(--fg-2);
    text-decoration: line-through;
  }
  .in {
    font-weight: 600;
  }
  img {
    flex: none;
    width: 24px;
    height: 24px;
    border-radius: 50%;
  }
  details {
    font-size: var(--fs-sm);
  }
  summary {
    padding: 4px 0;
    cursor: var(--cursor-pointer, pointer);
  }
  details.card {
    display: block;
  }
  details.card ol {
    margin: 10px 0;
  }
  .card summary {
    padding: 0;
  }
  details article {
    margin-top: 6px;
  }
  .warn {
    color: var(--warn);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .make {
    border-color: var(--ai);
    background: color-mix(in oklab, var(--ai) 26%, var(--bg-2));
    color: var(--fg-0);
  }
</style>
