# PoB Exilodus roadmap

What this fork adds to PoB Redux, and what comes next. The app opens on five tabs. Everything else PoB Redux
has (Optimize, Compare, loot filter, atlas planner, stash tracker, phone companion, assistant, MCP server) is
hidden behind More, not removed, and keeps getting upstream's updates.

The goal: open one page and see what you have, what you are building towards, what good players do, and
the single best next step.

## What other tools do well

Read from each project's own page or README in December 2026. Nobody tried them hands-on.

| Tool | Worth learning from | What it lacks for us |
|---|---|---|
| In-game Build Planner | Highlights your next passives and gems inside the game | Read-only, no numbers |
| Path of Building 2 | The numbers everyone trusts, compare tab, trade search | One build against one other |
| poe.ninja | League-wide heatmap | No plan, and its builds API is closed to other apps |
| Maxroll, Mobalytics | Guides in stages, one-click sharing | No averaging, no measured value |
| ePOE | Imports everything, heatmap, upgrades scored by PoB, levelling route | Heatmap is the league's, not the builds you picked |
| exiles.build | Your build against a target, with priorities | One target at a time |
| Exilewright, PoB Agent | Shows where to spend points, stage switcher | One build at a time |
| PoE Upgrade Checker, Exile Lens | "Is this item better for me?" on one key over the game | Not planners |
| pob2-mcp | An AI that plans and measures with PoB | No picture to look at |

**The gap we fill:** a heatmap of the builds *you* chose, weighed by what each pick is worth on *your*
character, that turns into a plan the game itself can show.

## What we borrowed, and from whom

Ideas only, no code. The one exception is PoB Redux itself: this app is a fork of it, which its MIT licence allows.

| In our app | Idea from | Our twist |
|---|---|---|
| Passive heatmap | poe.ninja, ePOE | Only the builds you pick, in weather colours, over the game's own art |
| Builds in stages by level | Maxroll, Mobalytics | One level slider that reads every build at once |
| Measured value of each pick | Path of Building, ePOE | Measured on your character, only for what your watchlist takes |
| Your build next to a target | exiles.build, PoB's Compare tab | Next to as many builds as you like, on every tab |
| "Where do my points go next?" | Exilewright, PoB Agent | Weighed by both popularity and measured gain |
| Better or worse item arrows | PoE Upgrade Checker, Exile Lens | Your gear against the watchlist's gear |
| Plan shown inside the game | The in-game Build Planner | Your plan is sent there |
| An AI that plans with PoB | pob2-mcp | An enhanced copy beside yours, with a reason for each change |
| Websites on a bookmarks bar | Chrome | They open inside the app |
| Account switcher | Instagram | Accounts, then characters, then builds |

## What we build towards

The user's own expectations, and how the app stands against each.

| Expectation | Where it stands |
|---|---|
| Clear at a glance, bare bones first | Five tabs, one column for your build. Extra tools behind More |
| Colour and pictures before text | Heat colours, green for what you have, violet for what the app added |
| My build in the middle, others to compare with | My build column on every tab, "Where I am" on the tree |
| Tell me what to do next | Up next on Overview, best passives on the tree, blue suggestions, Must have |
| Same steps for every build | Acts, every 5 or 10 levels, or maps, on Tree, Skills and Items |
| Everything editable, undo without limit | Passives, gems, spirit and gear, one undo for all of it |
| Mine kept apart from what the app suggests | Two groups with their own colour on every tab |
| Fast, light, no small bugs | Guides are read on a spare engine, so your build never waits |
| Looks and feels like tools I know | See "What we borrowed" |

## 1. The redesign

- [x] Account, then character, then builds, in one left column
- [x] Five tabs; the rest goes behind More
- [x] Watchlists: rename, refresh, top picks for your ascendancy, damage worked out the same way for each
- [x] Yours and From the app in two groups, on every tab
- [x] Five world lists: the average of the public guides for each way of playing your class
- [x] Skill tree: coloured lines and passives over the game's own art, ascendancy in the middle
- [x] Two tree views: heatmap and build counts ("3 of 9")
- [x] "Where I am" in white and "AI suggested" in blue on top of the comparison
- [x] Stars can count or not, everywhere
- [x] Stepping stones: any build split into acts, every 5 or 10 levels, or maps
- [x] Skills at a level: only gems that level can use; yours in bold green
- [x] Items: green, yellow and red arrows with the reason
- [x] Must have: what builds share at each step, ticked when you have it
- [x] Edit gems, spirit gems, passives and items from My build, with live numbers
- [x] Uncut gem level on every gem, details on hover
- [x] One undo for everything, without a limit
- [x] AI enhanced copy of your build with a reason for every change
- [x] Named copies: version 1, version 1.1, or any name
- [x] Websites as bookmarks that open inside the app
- [x] Up next: points, resistances, best passives and the gems that open soon, in one place
- [x] The app says when a newer PoB Exilodus is out and opens its download page

## 2. Done before the redesign

- [x] My character, My plans and Watchlist on one page
- [x] Heatmap of any number of builds, with select all and none
- [x] Rate builds 1 to 5; favourites on top; see which builds use anything
- [x] Add a build by link, code, file, drag and drop or one click from the clipboard
- [x] One readable folder: My character, My plans, Watchlist
- [x] Measured gain: what each popular passive adds to your damage or defence
- [x] Send the plan to the game's own Build Planner
- [x] Compare plan versions side by side
- [x] Show how current the game data is

## 3. Next

- [x] Pick another stage of a Mobalytics guide already on the list (levelling, early maps, endgame)
- [ ] Save the stepping stones as a plan of your own, one part per step, and send it to the game
- [ ] Measured gain for support gems and uniques, not only passives
- [ ] Gear targets per slot from the watchlist: the affixes good builds share, with a trade search
- [x] Refresh watchlist builds from their links
- [ ] Show what the author changed on a refresh
- [ ] Goals: cap resistances, reach a life total, and see what closes the gap
- [ ] History of your character: what changed between syncs

Suggested from what you asked for so far:

- [x] Every Must have you lack has a Trade button that opens the search for it
- [x] Gem reminder: which uncut gems to keep because your watchlist uses them within the next 5 levels
- [ ] Two builds side by side on one tree, each in its own colour
- [ ] What changed since last week in a world list
- [x] How close you are: passives, skills and gear against most of your watchlist, at your level

## 4. Later

- [ ] Loot filter tuned to the open plan
- [ ] Small always-on-top window with only the next step
- [ ] Item check from the clipboard against the plan
- [ ] Share a watchlist as one link
- [ ] Budget view with prices from poe.ninja's open economy API

## Not planned

- Reading poe.ninja's builds data. Its rules close that API to other apps. The page opens in the browser,
  and any build link copied from there can be added.
- Anything that reads the game's memory, clicks or presses keys.

## Game patches

The app never downloads game data while it runs. After a patch:

1. Path of Building Community updates its data. For big patches this takes days.
2. PoB Redux moves to that version and releases.
3. We merge that release, rebuild and test. The app then says that a newer version is out.

A build saved on an older passive tree still counts for skills, gear and stats, but not for the heatmap,
because passive ids can change between trees.
