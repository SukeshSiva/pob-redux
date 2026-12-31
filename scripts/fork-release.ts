/**
 * Packs this fork's Windows zip from a finished release build.
 *
 *   bun run build && TAURI_CONFIG="$(cat src-tauri/fork.conf.json)" cargo build --release -p pob-redux --features tauri/custom-protocol
 *   bun run fork:release         writes target/fork/PoB-Exilodus-<version>-windows.zip and prints its SHA-256
 *
 * The app updates itself from the zip of the newest release, so its name has to end in -windows.zip, its tag has to be
 * exilodus-<version>, and it has to hold pob-redux.exe, pob and pob1.
 */
import { $ } from "bun";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { createHash } from "node:crypto";

const { version } = JSON.parse(readFileSync("src-tauri/fork.conf.json", "utf8")) as { version: string };
const out = "target/fork";
const app = `${out}/PoB Exilodus`;
rmSync(out, { recursive: true, force: true });
mkdirSync(app, { recursive: true });

// The compiler leaves the builder's home folder, and so their name, in the program. Same length, so nothing in it moves.
let exe = readFileSync("target/release/pob-redux.exe");
const user = homedir().split(/[\\/]/).at(-1)!;
const other = "build".padEnd(user.length, "_").slice(0, user.length);
for (const sep of ["\\", "/", "\\\\"]) {
  const [from, to] = [Buffer.from(`Users${sep}${user}${sep}`), Buffer.from(`Users${sep}${other}${sep}`)];
  for (let at = exe.indexOf(from); at >= 0; at = exe.indexOf(from, at)) to.copy(exe, at);
}
if (exe.includes(Buffer.from(user))) console.warn(`The program still has "${user}" in it somewhere.`);
writeFileSync(`${app}/pob-redux.exe`, exe);
for (const dir of ["pob", "pob1"]) {
  if (!existsSync(`src-tauri/resources/${dir}`)) throw new Error(`src-tauri/resources/${dir} is missing: run bun run sync first`);
  cpSync(`src-tauri/resources/${dir}`, `${app}/${dir}`, { recursive: true });
}
cpSync("LICENSE", `${app}/LICENSE`);

const name = `PoB-Exilodus-${version}-windows.zip`;
await $`C:/Windows/System32/tar.exe -a -cf ${name} ${"PoB Exilodus"}`.cwd(out);
const zip = readFileSync(`${out}/${name}`);
console.log(`${out}/${name}\n${(zip.length / 1e6).toFixed(1)} MB\nSHA-256 ${createHash("sha256").update(zip).digest("hex")}`);
