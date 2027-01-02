# Working on PoB Exilodus

What this fork adds to PoB Redux, where it lives and how to change it. Building the app, translations and plugins in
general are in [CONTRIBUTING.md](../../CONTRIBUTING.md); what comes next is in the [roadmap](ROADMAP.md).

## The idea

Three panels, on the Tree, Skills and Items tabs:

1. **Guides**: what other builds do, from your own links, the app's lists and its top picks for your class.
2. **In game now**: your character as Path of Exile has it. It is read again when you come back to the app and every two
   minutes while it is open, and it lists what is left to do for your build.
3. **My build**: the build you are making, started from the character or from scratch. Every change shows what it does
   to the numbers, and every change can be undone.

A **project** holds the versions of one idea, such as "Heavy bleed". What is ticked on the watchlist belongs to the
project, not to a version. One build per character can be shown in the game: it is written to a single file in the game's
Build Planner, with the level each passive, gem and item is for, and rewritten after every change.

## Where things are

Almost everything is in two folders, so that merging PoB Redux stays easy.

`src/lib/hub/` is the interface. State is in `*.svelte.ts` files, plain functions in `*.ts`, and each has one job:

| File | What it does |
|---|---|
| `hub.svelte.ts` | The centre: character, projects, plans, watchlist, the numbers after each edit, the game's file |
| `HubRail.svelte` | Left column: character, projects and their versions |
| `WatchBar.svelte`, `WatchlistsView.svelte` | Ticking builds, adding builds |
| `SkillsHub.svelte`, `GearHub.svelte` | The guides panel on Skills and Items |
| `NowPanel.svelte`, `MyBuildPanel.svelte` | The other two panels |
| `bench.svelte.ts` | Putting gems and items on the build, by button or by dragging |
| `MyGems.svelte`, `MyGear.svelte` | The sockets and gear slots things are dropped on |
| `GemBrowser.svelte`, `UniqueBrowser.svelte` | Every gem and every unique, with search and sorting |
| `SyncButton.svelte` | The open version into the game |
| `why.ts`, `Why.svelte` | The reason behind each suggestion, in words |
| `order.ts` | Your own order of skills |
| `versions.ts`, `AiVersions.svelte` | AI versions under the version they came from, and the screen that makes and explains them |
| `loot.ts`, `picks.svelte.ts`, `LootPicker.svelte`, `native/src/loot.rs` | Items to highlight when they drop, and the filter file they go into |
| `card.svelte.ts`, `ItemCard.svelte` | The card that opens on a click on any item |
| `numbers.svelte.ts`, `VersionChart.svelte`, `Measured.svelte` | All versions side by side, and what the numbers are measured against |
| `look.css` | Our look, on top of `src/app.css` |
| `fight.ts`, `Fight.svelte`, `BuildNotes.svelte` | What the numbers assume, and notes |
| `sockets.ts`, `steps.ts`, `levels.ts` | Rules: support sockets, a build at a level, how builds are averaged |
| `curate.ts`, `world.svelte.ts` | Which public guides make up the app's lists |
| `enhance.svelte.ts`, `swaps.ts`, `next.svelte.ts` | Trying changes and keeping what measures better |
| `aims.svelte.ts`, `Goals.svelte` | Numbers to reach, and what closes the gap |
| `journal.svelte.ts`, `History.svelte`, `diff.ts` | What changed: on the character, in a guide, in a world list |
| `worth.svelte.ts` | What an item would do for the open build, tried one at a time |
| `check.svelte.ts`, `ItemCheck.svelte` | The verdict on an item copied in the game |
| `targets.ts`, `shop.ts`, `prices.svelte.ts` | Affixes to aim for, trade searches, the cheapest listing |
| `share.ts` | A watchlist as one link |
| `NextPublisher.svelte`, `NextWindow.svelte`, `todo.ts` | The small window: the main window writes what is next, the small one shows it |
| `sites.svelte.ts` | Websites as tabs |

`plugins/build-blend/native/` is the Rust half: it reads builds, keeps the watchlist, the characters and the plan files,
and gives the assistant its tools. `own.rs` has the character and the plans, `digest.rs` turns a build into what the
interface compares, `blend.rs` averages builds, `folder.rs` follows the build folder.

Outside those two folders the fork touches PoB Redux in few places: `src/App.svelte` (the panels),
`src/lib/views/TreeView.svelte` and `src/lib/tree/scene.ts` (the heatmap), `crates/pob-engine/lua/bridge.lua` (levels in
the game's file, `support_gains`, goals by resistance), `src-tauri/src/overlay_window.rs` (the small window) and `src-tauri/src/self_update.rs` (updates). Keep it that way: new things go in the hub.

## Rules that keep it working

- Every number comes from Path of Building's own code through `engine`. Never work one out in TypeScript or Rust.
- Every change to the build goes through `hub.edit("What it did", ...)`. That makes it one undo step, measures it and
  sends it to the game's file. Several engine calls in one `edit` still undo together.
- Work that reads another build uses the spare engine (`Work` in `own.rs`), so the open build and its undo history are
  left alone.
- Trying many things on the open build goes in small parts, and stops when the build changes. One long call makes the
  next click wait.
- Plans are never deleted: they move to `My plans/Removed`.
- One look everywhere. A gem is always a `GemChip`, "3 of 4 builds" is always a `Share`, hover cards go through `tip`.
- A request about one screen goes to every similar screen.

## Files it writes

In the build folder: `My character/<name>.xml`, `Watchlist/*.xml` and `My plans/<character>/<project>/<version>.xml`.
In the game's folder: `<character>.build`. The character's earlier readings are in the app's own data folder, in
`history-poe2.json`. Ticks, open panels, goals, prices and endgame picks are in the window's local storage, under
keys that start with `pob-redux:hub`.

## Checks

```sh
bun run check && bun run check:plugins && bun test
cargo test -p pobredux-plugin-build-blend --tests
cargo test -p pob-redux --lib
```

To try something without touching your own builds, start the app with `POB_REDUX_USER_DIR` set to an empty folder.

## Taking in a new PoB Redux

```sh
bun run fork:update --look   # what is new
bun run fork:update          # merge it; kept only if every check passes
bun run fork:update --undo   # take it out again
```

## Releasing

1. Raise `version` in `src-tauri/fork.conf.json`.
2. Run the checks, then the two commands at the top of `scripts/fork-release.ts`.
3. Unpack the zip somewhere new and open every tab.
4. Publish it as a GitHub release with the tag `exilodus-<version>`. A `v*` tag would start PoB Redux's own release.

The app looks for a newer release when it starts. Its button downloads the zip, checks it against the SHA-256 GitHub lists,
swaps it in on the restart and keeps the old version, which Settings > About can put back.
