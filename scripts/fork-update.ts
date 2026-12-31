/**
 * Brings the newest PoB Redux into this fork, and takes it out again.
 *
 *   bun run fork:update          merge upstream/main, check it, keep it only if every check passes
 *   bun run fork:update --look   only say what is new
 *   bun run fork:update --undo   take the last merge out again; work done since stays
 *
 * It works on a branch of its own, so a merge that conflicts or fails a check leaves your branch as it was.
 */
import { $ } from "bun";

const UPSTREAM = "https://github.com/pobredux/pob-redux.git";
const args = process.argv.slice(2);
const git = async (...a: string[]) => (await $`git ${a}`.quiet().text()).trim();
const tries = async (...a: string[]) => (await $`git ${a}`.quiet().nothrow()).exitCode === 0;
const stop = (why: string): never => {
  console.error(why);
  process.exit(1);
};

const branch = await git("branch", "--show-current");
if (!branch || branch === "main") stop("Switch to the fork's own branch first (build-blend).");
if (!args.includes("--look") && (await git("status", "--porcelain", "--untracked-files=no"))) stop("Commit your changes first, so nothing of yours gets mixed into the merge.");

// The last merge, and the undo or redo of it that counts now. Git thinks an undone merge is still in, so the next
// update has to bring it back before it adds what is newer.
const last = await git("log", "--merges", "--grep=^merge: PoB Redux", "--format=%H", "-1");
let tip = last;
let undone = false;
for (let next = tip; next; ) {
  next = await git("log", "--grep", `This reverts commit ${tip}`, "--format=%H", "-1");
  if (next) [tip, undone] = [next, !undone];
}

if (args.includes("--undo")) {
  if (!last) stop("There is no merge from PoB Redux to undo.");
  if (undone) stop("The last merge was already undone.");
  if (!(await tries("revert", ...(tip === last ? ["-m", "1"] : []), "--no-edit", tip))) {
    await tries("revert", "--abort");
    stop("Later work builds on that merge, so it cannot be taken out by itself. Nothing was changed.");
  }
  console.log("Undone. bun run fork:update brings it back.");
  process.exit(0);
}

if (!(await tries("remote", "get-url", "upstream"))) await git("remote", "add", "upstream", UPSTREAM);
// Without its tags: a v* tag pushed to this fork would start upstream's release workflow.
await git("fetch", "--no-tags", "upstream", "main");
const count = Number(await git("rev-list", "--count", "HEAD..upstream/main"));
const version = JSON.parse(await git("show", "upstream/main:package.json")).version as string;
if (undone) console.log("The last merge was undone. This brings it back too.");
if (!count && !undone) {
  console.log(`Up to date: this fork already has everything in PoB Redux ${version}.`);
  process.exit(0);
}
if (count) console.log(`PoB Redux ${version} has ${count} new commits:\n${await git("log", "--no-merges", "--format=- %s", "HEAD..upstream/main")}`);
if (args.includes("--look")) process.exit(0);

const pins = (await git("diff", "--name-only", "HEAD...upstream/main", "--", "pob-sync.toml", "patches", "crates/pob-sync")) !== "";
const trial = `merge-${version}`;
if (await tries("rev-parse", "--verify", trial)) stop(`A branch called ${trial} is left from an earlier try. Look at it, delete it, then run this again.`);
await git("switch", "-c", trial);
const back = async () => {
  await git("switch", branch);
};
if (undone && !(await tries("revert", "--no-edit", tip))) {
  await tries("revert", "--abort");
  await back();
  await git("branch", "-D", trial);
  stop(`The undone merge no longer fits on top of later work. Nothing was changed. To do it by hand: git revert ${tip.slice(0, 8)}`);
}
if (count && !(await tries("merge", "--no-ff", "-m", `merge: PoB Redux ${version}`, "upstream/main"))) {
  const files = await git("diff", "--name-only", "--diff-filter=U");
  await git("merge", "--abort");
  await back();
  await git("branch", "-D", trial);
  stop(`These files changed on both sides and need a person to decide:\n${files.replace(/^/gm, "  ")}\nNothing was changed. To do it by hand: git merge upstream/main`);
}

const checks: [string, string[]][] = [
  ["packages", ["install", "--frozen-lockfile"]],
  ["types", ["run", "check"]],
  ["plugins", ["run", "check:plugins"]],
  ["tests", ["test"]],
];
for (const [name, cmd] of checks) {
  console.log(`Checking ${name}`);
  const r = await $`bun ${cmd}`.quiet().nothrow();
  if (r.exitCode === 0) continue;
  console.error((r.stdout.toString() + r.stderr.toString()).split("\n").slice(-40).join("\n"));
  await git("checkout", "--", ".");
  await back();
  await $`bun install --frozen-lockfile`.quiet().nothrow();
  stop(`The merge fails at "${name}", so ${branch} was left alone. The try is on the branch ${trial}.`);
}
await git("checkout", "--", ".");
await back();
await git("merge", "--ff-only", trial);
await git("branch", "-d", trial);
console.log(`Done: ${branch} now has PoB Redux ${version}. Take it out again with: bun run fork:update --undo`);
if (pins) console.log("Path of Building's data moved too: update both checkouts and run bun run sync:fast before you build (CONTRIBUTING.md, Update the bundled PoB data).");
console.log("Next: run the Rust tests, build the app and open one of your builds before you release it.");
