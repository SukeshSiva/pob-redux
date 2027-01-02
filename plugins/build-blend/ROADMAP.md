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
| Clear at a glance, bare bones first | Five tabs, three panels: guides, in game now, my build. Extra tools behind More |
| Colour and pictures before text | Heat colours, green for what you have, violet for what the app added |
| My build in the middle, others to compare with | My build column on every tab, "Where I am" on the tree |
| Tell me what to do next | Up next and Goals on Overview, best passives on the tree, blue suggestions, Must have, and a small window over the game |
| Same steps for every build | Acts, every 5 or 10 levels, or maps, on Tree, Skills and Items |
| Everything editable, undo without limit | Passives, gems, spirit and gear, one undo for all of it |
| Mine kept apart from what the app suggests | Yours, From the app and Top picks, each with its own colour on every tab |
| Building feels like the game | Sockets and gear slots to drop things on, open and locked sockets as your gems have them |
| Useful at any point in the game | Improve what I have now works from the character as it is, at any level |
| One place per idea | Projects, each with its versions and its own watchlist |
| Fast, light, no small bugs | Guides are read on a spare engine, so your build never waits |
| Looks and feels like tools I know | See "What we borrowed" |

## 1. The redesign

- [x] Account, then character, then builds, in one left column
- [x] Five tabs; the rest goes behind More
- [x] Watchlists: rename, refresh, top picks for your ascendancy, damage worked out the same way for each
- [x] Yours, From the app and Top picks in three groups, on every tab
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
- [x] The app updates itself with one button, and an update can be undone in Settings
- [x] Three panels: guides, your character in the game now, and the build you make
- [x] Support sockets: used, open and still locked, with the orb that opens each
- [x] Every gem and every unique in the game to browse, search, filter and sort, not only what builds use
- [x] Drag and drop: gems into sockets and between skills, items onto slots, builds between projects
- [x] Projects: many versions of one idea, with one watchlist for all of them
- [x] One file in the game per character, with levels, rewritten after every change
- [x] Endgame items always in view, with a list of your own to work towards
- [x] What is left to do in the game for the open build
- [x] Improve what I have now: a build from the character as it is, with tested changes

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

## 3. Done in 1.2.0

- [x] Measured gain for support gems and uniques, not only passives. A support is measured on the skill it goes into
- [x] Gear targets per slot from the watchlist: the affixes good builds share, with a trade search for the ticked ones
- [x] What the author changed, after a refresh of a watchlist build
- [x] Goals: cap resistances, reach a life total or any of ten numbers, and see which passives and items close the gap
- [x] History of your character: what changed between readings, in numbers, gear, gems and passives
- [x] Two builds on one tree, each in its own colour, white where they agree
- [x] What changed in a world list since it was last read
- [x] Loot filter tuned to the open plan: one button highlights its uniques and bases, and leaves your own rules alone. Replaced in 1.3.0 by the item picker
- [x] Small always-on-top window with the next step and the verdict on the last item you copied
- [x] Item check from the clipboard: better or worse, why, and how many of the wanted affixes it has
- [x] Share a watchlist as one link, with names and stars
- [x] Budget view: what the items you lack sell for and what each does for you. Prices are live listings from the
  official trade site. poe.ninja asks apps to serve its price data from a server of their own, which we don't have

Done earlier:

- [x] Pick another stage of a Mobalytics guide already on the list (levelling, early maps, endgame)
- [x] Refresh watchlist builds from their links
- [x] Every Must have you lack has a Trade button that opens the search for it
- [x] Gem reminder: which uncut gems to keep because your watchlist uses them within the next 5 levels
- [x] How close you are: passives, skills and gear against most of your watchlist, at your level

## 4. Asked for, built, and missing from this list until now

Found by reading every request again on 1 January 2027.

- [x] One ticked build shows as itself, green and red against yours; the heatmap starts at two
- [x] A click on a passive takes it, the next click gives it back, and the view stays where it was
- [x] "Where I am" switches on at once
- [x] Ratings run from 1 to 5 stars and every build starts at 1
- [x] "Which builds use this" on everything that is counted: hover the number
- [x] Damage and toughness on every build you watch, worked out the same way for all of them
- [x] Hover any gem for its details, with the level and the uncut gem it needs
- [x] Sort gems and uniques: by what they do for you, by use, by level, by name
- [x] Start a build from scratch, from a file or from a code, without signing in
- [x] Bare bones first: five tabs, everything else behind More
- [x] Light on the PC: other builds are read on a spare engine, and trying things happens in slices, so a click never
  waits behind them
- [x] Take in a new PoB Redux with one command, kept only if the checks pass, with an undo. 0.9.81 is in
- [x] What was borrowed from whom, in this file
- [x] A guide for contributors, in [README.md](README.md)

## 5. Clearer and lighter (1.3.0)

Asked for on 1 January 2027.

- [x] One big Sync button on every tab: the version that is open goes into the game
- [x] A short paragraph of why on every suggestion: passives, supports, spirit gems, gear, goals, must-haves
- [x] Suggestions are about the skill that hits hardest, not the one the game lists first. A support only goes in when builds
  that run that skill use it, and a gem more of them trust is not given up for a bigger number. What was tried and left out is
  listed, with the reason
- [x] "3 of 4" counts the builds that run that skill, all levels of a support together. No more "1 of 1"
- [x] What the stars do, in words, next to them; the "My stars count" switch is only there when some build has more than one
- [x] Ticks stay as you set them while the list is read again
- [x] The watchlist bar in tidy rows, with all, none and fold
- [x] The tree without anything on it, and your own tree shown, highlighted or hidden
- [x] Plan gems for sockets that are still locked
- [x] "Taken by at least" works on Every gem too, together with any sort
- [x] Your own order of skills and spirit gems: drag one between others. Both panels and Overview follow it
- [x] Back from behind More, made simple: what you fight, campaign bonuses, notes
- [x] Damage is only compared when both sides measure the same skill
- [x] Bigger, lighter text
- [x] AI versions sit under the version they were made from: project, version, AI version 1, 2, 3. Each saved version has its own.
  An older "Better at level 50" build can be put under any version from its menu
- [x] The AI screen shows four steps as they run, before and after in bars, and a card with the reason for each change
- [x] Our own look on every screen, dark and light: `look.css` on top of PoB Redux's
- [x] Loot filter on Items: every item of every act from every watchlist, ticked one by one or a whole act at once. The picks go
  on top of the filter you already play with, in a file of their own. Nothing is hidden and no line of yours changes
- [x] Click any item, on any screen, for its card: stats, what it does for you, trade, try on, loot pick
- [x] Choose what an AI version goes for: balanced, damage or toughness, by the builds you ticked
- [x] The watchlist bar on one grid: names left, choices right, every row in line
- [x] Passive suggestions say when a point has to come from a trial, and put those after the ones you can take now
- [x] Lua collects sooner, so the same work settles at about 570 MB where it took 735
- [x] Lighter on the PC: unused memory goes back after a moment of calm

## 6. Numbers you can trust (1.3.1)

Asked for on 2 January 2027.

- [x] Your own builds are measured against a boss of your level. Path of Building's default is a level 82 endgame boss, whose
  armour halved a level 50 character's hits. An endgame boss can still be picked under What you fight. A build that was only just started is measured the same way
- [x] Next to it, what the game's own skill panel should say, so the two can be held against each other
- [x] Held against the game on a level 50 character: life, energy shield, mana, spirit and all resistances are the same, five
  skills are within 1.1%, and one with a cooldown is 4% over. Tried with every skill gem and weapon type, so none is left out
- [x] Your version and all AI versions in one chart, measured anew and against the same enemy
- [x] Picking an endgame boss is remembered with the build, which Path of Building itself does not do
- [x] History keeps readings from before this apart, so the new way to measure does not look like a jump in damage

## 7. Only play can prove

Built and tested outside the game. These need a look while playing:

- Whether the game picks up a changed build file while it runs, or only when the Build Planner is opened again
- The small window over the game. The game has to run windowed or borderless for it to be seen
- The loot filter in the game after Add to my item filter
- Whether the game's skill panel agrees on other classes, and on spells. Minions and damage over time show no such number yet
- How much memory the page lets go of while the game is in front. It is told to; the effect is not measured yet

## Not planned

- Reading poe.ninja's builds data. Its rules close that API to other apps. The page opens in the browser,
  and any build link copied from there can be added.
- Anything that reads the game's memory, clicks or presses keys.

## Game patches

The app never downloads game data while it runs. After a patch:

1. Path of Building Community updates its data. For big patches this takes days.
2. PoB Redux moves to that version and releases.
3. `bun run fork:update` merges that release and keeps it only if the checks pass; then we build, test and release.
   The app then offers the new version.

A build saved on an older passive tree still counts for skills, gear and stats, but not for the heatmap,
because passive ids can change between trees.
