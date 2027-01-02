//! The user's own builds: the character as it is in game, and the plans made from it, each a build file.

use std::collections::BTreeMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use pobredux_plugin_api::{Dir, Game, Host};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::digest::{self, Digest};
use crate::folder::{file_name, free, modified, root, write, xml_files, CHARACTER, PLANS, REMOVED};
use crate::{load, select_class, text};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Character {
    pub name: String,
    #[serde(default)]
    pub account: Option<String>,
    /// Milliseconds since 1970.
    pub synced_at: u64,
    /// What the account sent, to skip the import when nothing changed.
    pub data: String,
    pub xml: String,
    pub digest: Digest,
    /// Read since the app measures the strongest skill; before that it was whichever the game listed first.
    #[serde(default)]
    pub strongest: bool,
    /// Measured against a boss of the character's level; before that it was PoB's level 82 one.
    #[serde(default)]
    pub near: bool,
}

impl Character {
    /// Support sockets each skill gem has in the game, used or not. The import keeps only the gems in them.
    pub fn sockets(&self) -> BTreeMap<String, usize> {
        let data: Value = serde_json::from_str(&self.data).unwrap_or_default();
        let mut out = BTreeMap::new();
        for skill in data["character"]["skills"].as_array().or_else(|| data["skills"].as_array()).into_iter().flatten() {
            if let (Some(name), Some(open)) = (skill["typeLine"].as_str(), skill["gemSockets"].as_array()) {
                let most = out.entry(name.to_string()).or_insert(0);
                *most = open.len().max(*most);
            }
        }
        out
    }
}

fn file(host: &dyn Host, kind: &str) -> Result<PathBuf, String> {
    let game = match host.game() {
        Game::Poe1 => "poe1",
        Game::Poe2 => "poe2",
    };
    Ok(host.dir(Dir::Data)?.join(format!("{kind}-{game}")))
}

/// Every character the user added, and which one the app is about now.
#[derive(Default, Serialize, Deserialize)]
pub struct Characters {
    active: usize,
    pub list: Vec<Character>,
}

impl Characters {
    fn find(&self, args: &Value) -> Result<usize, String> {
        let name = text(args, "name").ok_or("name is required")?;
        let account = text(args, "account");
        self.list.iter().position(|c| c.name == name && (account.is_none() || c.account.as_deref() == account)).ok_or_else(|| format!("{name} is not in the app yet"))
    }
}

pub fn characters(host: &dyn Host) -> Result<Characters, String> {
    let read = |path: &Path| std::fs::read(path).map_err(|e| e.to_string());
    let path = file(host, "characters")?.with_extension("json");
    if path.exists() {
        return serde_json::from_slice(&read(&path)?).map_err(|e| format!("{}: {e}", path.display()));
    }
    // Earlier versions kept one character in a file of its own.
    let one = file(host, "character")?.with_extension("json");
    if !one.exists() {
        return Ok(Characters::default());
    }
    let list = vec![serde_json::from_slice(&read(&one)?).map_err(|e| format!("{}: {e}", one.display()))?];
    Ok(Characters { active: 0, list })
}

fn keep(host: &dyn Host, all: &Characters) -> Result<(), String> {
    host.write_atomic(&file(host, "characters")?.with_extension("json"), &serde_json::to_vec(all).map_err(|e| e.to_string())?)
}

pub fn character(host: &dyn Host) -> Result<Option<Character>, String> {
    let mut all = characters(host)?;
    Ok((all.active < all.list.len()).then(|| all.list.swap_remove(all.active)))
}

pub fn pick(host: &dyn Host, args: &Value) -> Result<(), String> {
    let mut all = characters(host)?;
    all.active = all.find(args)?;
    keep(host, &all)
}

/// Takes a character off the app's list; its build files stay where they are.
pub fn forget(host: &dyn Host, args: &Value) -> Result<(), String> {
    let mut all = characters(host)?;
    let at = all.find(args)?;
    all.list.remove(at);
    if all.active > at || all.active >= all.list.len() {
        all.active = all.active.saturating_sub(1);
    }
    keep(host, &all)
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

/// Reads the account's character through PoB's importer and makes it the active one.
pub fn sync(host: &dyn Host, work: &Work, args: &Value) -> Result<(), String> {
    let name = text(args, "name").ok_or("name is required")?;
    let data = text(args, "data").ok_or("data is required")?;
    let account = text(args, "account");
    let mut all = characters(host)?;
    let at = all.list.iter().position(|c| c.name == name && (c.account.is_none() || c.account.as_deref() == account));
    let next = match at.map(|i| &all.list[i]).filter(|c| c.data == data && c.strongest && c.near) {
        Some(c) => Character { synced_at: now(), account: account.map(str::to_string), ..c.clone() },
        None => {
            // The game lists skills in any order, and PoB would measure the first: a dash, as likely as not.
            let xml = work.import("import_character", json!({ "data": data, "name": name, "account": account }))?;
            let digest = digest::reference(work.engine(), json!({ "xml": xml, "label": name }))?;
            Character { name: name.into(), account: account.map(str::to_string), synced_at: now(), data: data.into(), xml, digest, strongest: true, near: true }
        }
    };
    if let Some(builds) = root(args) {
        write(host, &builds.join(CHARACTER).join(format!("{}.xml", file_name(name))), &next.xml)?;
    }
    remember(host, at.map(|i| &all.list[i]), &next)?;
    all.active = at.unwrap_or(all.list.len());
    match at {
        Some(i) => all.list[i] = next,
        None => all.list.push(next),
    }
    keep(host, &all)
}

/// How many readings of each character are kept.
const KEPT: usize = 120;

/// The character as it was at one moment, without the items' full text.
#[derive(Serialize, Deserialize)]
struct Past {
    name: String,
    account: Option<String>,
    at: u64,
    digest: Digest,
    #[serde(default)]
    near: bool,
}

fn past(host: &dyn Host) -> Result<Vec<Past>, String> {
    let path = file(host, "history")?.with_extension("json");
    if !path.exists() {
        return Ok(Vec::new());
    }
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    serde_json::from_slice(&bytes).map_err(|e| format!("{}: {e}", path.display()))
}

/// Adds a reading to the character's history when it is not the same build as the one before.
fn remember(host: &dyn Host, before: Option<&Character>, next: &Character) -> Result<(), String> {
    let same = before.is_some_and(|b| b.digest.same_build(&next.digest));
    if same && before.is_some_and(|b| b.near == next.near) {
        return Ok(());
    }
    let mut all = past(host)?;
    let own = |p: &Past| p.name == next.name && p.account == next.account;
    if same {
        // The same build measured anew: the last reading takes the new numbers, so the next change is not mistaken for a jump.
        let Some(last) = all.iter_mut().rev().find(|p| own(p)) else { return Ok(()) };
        last.digest.stats.clone_from(&next.digest.stats);
        last.near = next.near;
        return host.write_atomic(&file(host, "history")?.with_extension("json"), &serde_json::to_vec(&all).map_err(|e| e.to_string())?);
    }
    // The first change is only worth something next to what was there before it.
    let first = before.filter(|_| !all.iter().any(own));
    for c in first.into_iter().chain([next]) {
        let mut digest = c.digest.clone();
        digest.items.iter_mut().for_each(|i| i.text.clear());
        all.push(Past { name: next.name.clone(), account: next.account.clone(), at: c.synced_at, digest, near: c.near });
    }
    let mut extra = all.iter().filter(|p| own(p)).count().saturating_sub(KEPT);
    all.retain(|p| {
        let drop = extra > 0 && own(p);
        extra -= usize::from(drop);
        !drop
    });
    host.write_atomic(&file(host, "history")?.with_extension("json"), &serde_json::to_vec(&all).map_err(|e| e.to_string())?)
}

/// The kept readings of the active character, oldest first.
pub fn history(host: &dyn Host) -> Result<Value, String> {
    let Some(c) = character(host)? else { return Ok(json!([])) };
    let own = past(host)?.into_iter().filter(|p| p.name == c.name && p.account == c.account);
    Ok(json!(own
        .map(|mut p| {
            if !p.near {
                p.digest.stats.retain(|s| s.stat != "CombinedDPS" && s.stat != "TotalEHP");
            }
            let mut v = json!(p.digest);
            v["at"] = json!(p.at);
            v
        })
        .collect::<Vec<_>>()))
}

/// Where builds are read: an engine of its own when there is one, else the open build's, which is then put back.
pub struct Work<'a> {
    pub host: &'a dyn Host,
    /// Started by the first build that has to be read, as most checks of a folder find nothing new.
    aside: std::cell::OnceCell<Option<Box<dyn Host + 'a>>>,
}

impl<'a> Work<'a> {
    pub fn new(host: &'a dyn Host) -> Self {
        Work { host, aside: std::cell::OnceCell::new() }
    }

    fn aside(&self) -> Option<&dyn Host> {
        self.aside.get_or_init(|| self.host.aside()).as_deref().map(|h| h as &dyn Host)
    }

    pub fn is_aside(&self) -> bool {
        self.aside().is_some()
    }

    pub fn engine(&self) -> &dyn Host {
        self.aside().unwrap_or(self.host)
    }

    pub fn import(&self, method: &str, params: Value) -> Result<String, String> {
        match self.aside() {
            Some(engine) => made_aside(engine, method, params),
            None => borrow(self.host, method, params),
        }
    }
}

/// The XML of a build that PoB can only import into the open build's place. The open build is put back after, whatever happens.
pub fn borrow(host: &dyn Host, method: &str, params: Value) -> Result<String, String> {
    borrow_with(host, || host.engine(method, params).and_then(|_| strongest(host, method)))
}

/// A character's damage is measured on the skill that hits hardest. A guide's is settled by its title, in `digest::measured`.
fn strongest(host: &dyn Host, method: &str) -> Result<(), String> {
    if method == "import_character" {
        if host.game() == Game::Poe2 {
            host.engine("set_enemy", json!({ "boss": "Boss" }))?;
        }
        host.engine("skill_damage", json!({ "pick": true }))?;
    }
    Ok(())
}

/// `borrow` on an engine nobody is looking at, so nothing has to be put back.
pub fn made_aside(host: &dyn Host, method: &str, params: Value) -> Result<String, String> {
    let made = host.engine(method, params).and_then(|_| strongest(host, method)).and_then(|()| host.engine("save_build_xml", json!({})));
    // A digest is read against the open build, and one compared with itself would list no differences.
    host.engine("new_build", json!({}))?;
    made?["xml"].as_str().map(str::to_string).ok_or_else(|| "that build could not be read".into())
}

fn borrow_with(host: &dyn Host, make: impl FnOnce() -> Result<(), String>) -> Result<String, String> {
    let open = host.engine("get_build", json!({}))?;
    let kept = host.engine("save_build_xml", json!({}))?;
    let backup = file(host, "open-build")?.with_extension("xml");
    host.write_atomic(&backup, kept["xml"].as_str().ok_or("the open build could not be kept")?.as_bytes())?;
    let xml = make()
        .and_then(|_| host.engine("save_build_xml", json!({})))
        .and_then(|b| b["xml"].as_str().map(str::to_string).ok_or_else(|| "that build could not be read".into()));
    let mut back = json!({ "xml": kept["xml"], "name": open["name"], "unsaved": kept["unsaved"] });
    if open["file"].is_string() {
        back["path"] = open["file"].clone();
        back["fileModified"] = kept["fileModified"].clone();
    }
    host.engine("load_build_xml", back).map_err(|e| format!("the open build could not be put back ({e}); a copy is in {}", backup.display()))?;
    xml
}

fn folders(dir: &Path) -> Vec<(String, PathBuf)> {
    let mut found: Vec<(String, PathBuf)> =
        std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.is_dir()).map(|p| (p.file_name().unwrap_or_default().to_string_lossy().into_owned(), p)).collect();
    found.retain(|(name, _)| name != REMOVED);
    found.sort();
    found
}

struct PlanFile {
    /// The character's folder; a plan directly in My plans belongs to nobody in particular.
    owner: Option<String>,
    /// The folder inside it that holds the versions of one idea.
    project: Option<String>,
    path: PathBuf,
}

fn plan_files(builds: &Path) -> Vec<PlanFile> {
    let dir = builds.join(PLANS);
    let mut found: Vec<PlanFile> = xml_files(&dir).into_iter().map(|path| PlanFile { owner: None, project: None, path }).collect();
    for (owner, sub) in folders(&dir) {
        found.extend(xml_files(&sub).into_iter().map(|path| PlanFile { owner: Some(owner.clone()), project: None, path }));
        for (project, inner) in folders(&sub) {
            found.extend(xml_files(&inner).into_iter().map(|path| PlanFile { owner: Some(owner.clone()), project: Some(project.clone()), path }));
        }
    }
    found
}

fn owner_dir(builds: &Path, args: &Value) -> PathBuf {
    let dir = builds.join(PLANS);
    match text(args, "owner").map(file_name).filter(|o| !o.is_empty()) {
        Some(owner) => dir.join(owner),
        None => dir,
    }
}

/// The folder of the project `key` names, or the character's own when it names none.
fn project_dir(builds: &Path, args: &Value, key: &str) -> Result<PathBuf, String> {
    let dir = owner_dir(builds, args);
    match text(args, key) {
        None => Ok(dir),
        Some(name) => {
            let name = file_name(name);
            if name.is_empty() || name.eq_ignore_ascii_case(REMOVED) {
                return Err("that name cannot be a folder name".into());
            }
            Ok(dir.join(name))
        }
    }
}

/// Every project of a character, also one with nothing in it yet.
pub fn projects(builds: &Path, args: &Value) -> Value {
    if text(args, "owner").is_none() {
        return json!([]);
    }
    json!(folders(&owner_dir(builds, args)).into_iter().map(|(name, _)| name).collect::<Vec<_>>())
}

pub fn new_project(builds: &Path, args: &Value) -> Result<Value, String> {
    text(args, "owner").ok_or("choose a character first")?;
    let dir = project_dir(builds, args, "name")?;
    if dir.exists() {
        return Err(format!("there is already a project called {}", dir.file_name().unwrap_or_default().to_string_lossy()));
    }
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    Ok(json!({ "name": dir.file_name().unwrap_or_default().to_string_lossy() }))
}

pub fn rename_project(builds: &Path, args: &Value) -> Result<Value, String> {
    text(args, "project").ok_or("project is required")?;
    text(args, "name").ok_or("name is required")?;
    let (old, new) = (project_dir(builds, args, "project")?, project_dir(builds, args, "name")?);
    if new != old {
        if new.exists() && new.to_string_lossy().to_lowercase() != old.to_string_lossy().to_lowercase() {
            return Err("there is already a project with that name".into());
        }
        std::fs::rename(&old, &new).map_err(|e| format!("{}: {e}", old.display()))?;
    }
    Ok(json!({ "name": new.file_name().unwrap_or_default().to_string_lossy() }))
}

/// Moves a project's plans to My plans\Removed and takes its folder away once nothing is left in it.
pub fn remove_project(builds: &Path, args: &Value) -> Result<Value, String> {
    text(args, "project").ok_or("project is required")?;
    let dir = project_dir(builds, args, "project")?;
    for path in xml_files(&dir) {
        bin(builds, &path)?;
    }
    // Anything the app did not put there keeps the folder alive.
    let _ = std::fs::remove_dir(&dir);
    Ok(Value::Null)
}

/// Moves a plan to another project of the same character, or out of any.
pub fn move_plan(builds: &Path, args: &Value) -> Result<Value, String> {
    let old = plan_at(builds, args)?;
    let dir = project_dir(builds, args, "project")?;
    let name = text(args, "name").map(file_name).filter(|n| !n.is_empty()).unwrap_or_else(|| old.file_stem().unwrap_or_default().to_string_lossy().into_owned());
    let new = dir.join(format!("{name}.xml"));
    if new != old {
        if new.exists() {
            return Err(format!("there is already a build called {name} there"));
        }
        std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        std::fs::rename(&old, &new).map_err(|e| format!("{}: {e}", old.display()))?;
    }
    Ok(json!({ "path": new.to_string_lossy() }))
}

pub fn plans(builds: &Path) -> Vec<Value> {
    let mut found: Vec<(u64, PlanFile)> = plan_files(builds).into_iter().filter_map(|p| Some((modified(&p.path)?, p))).collect();
    found.sort_by_key(|(at, _)| std::cmp::Reverse(*at));
    found.iter().map(|(at, p)| json!({ "name": p.path.file_stem().unwrap_or_default().to_string_lossy(), "path": p.path.to_string_lossy(), "modified": at, "owner": p.owner, "project": p.project })).collect()
}

/// The plan file `path` names, refusing anything that is not one.
fn plan_at(builds: &Path, args: &Value) -> Result<PathBuf, String> {
    let path = PathBuf::from(text(args, "path").ok_or("path is required")?);
    plan_files(builds).into_iter().map(|p| p.path).find(|p| *p == path).ok_or_else(|| "that plan is not in My plans".into())
}

pub fn rename_plan(builds: &Path, args: &Value) -> Result<Value, String> {
    let old = plan_at(builds, args)?;
    let name = file_name(text(args, "name").ok_or("name is required")?);
    if name.is_empty() {
        return Err("that name cannot be a file name".into());
    }
    let new = old.with_file_name(format!("{name}.xml"));
    if new != old {
        // Windows sees a change of capitals as the same file.
        if new.exists() && new.to_string_lossy().to_lowercase() != old.to_string_lossy().to_lowercase() {
            return Err(format!("there is already a plan called {name}"));
        }
        std::fs::rename(&old, &new).map_err(|e| format!("{}: {e}", old.display()))?;
    }
    Ok(json!({ "path": new.to_string_lossy(), "name": name }))
}

/// Moves a plan to My plans\Removed, so nothing is lost by a click.
pub fn remove_plan(builds: &Path, args: &Value) -> Result<Value, String> {
    bin(builds, &plan_at(builds, args)?)?;
    Ok(Value::Null)
}

fn bin(builds: &Path, old: &Path) -> Result<(), String> {
    let bin = builds.join(PLANS).join(REMOVED);
    std::fs::create_dir_all(&bin).map_err(|e| format!("{}: {e}", bin.display()))?;
    std::fs::rename(old, free(&bin, &old.file_stem().unwrap_or_default().to_string_lossy())).map_err(|e| format!("{}: {e}", old.display()))
}

#[derive(Serialize, Deserialize)]
struct Measured {
    path: PathBuf,
    modified: u64,
    digest: Digest,
}

/// Every saved plan's numbers, worked out again only for a file that changed.
pub fn plan_stats(host: &dyn Host, work: &Work, builds: &Path) -> Result<Value, String> {
    let cache = file(host, "plan-stats")?.with_extension("json");
    let mut known: Vec<Measured> = std::fs::read(&cache).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    let mut rows = Vec::new();
    let mut kept = Vec::new();
    for PlanFile { path, .. } in plan_files(builds) {
        let at = modified(&path).unwrap_or(0);
        let name = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
        let entry = match known.iter().position(|m| m.path == path && m.modified == at) {
            Some(i) => known.swap_remove(i),
            None => match digest::reference(work.engine(), json!({ "path": path.to_string_lossy(), "label": name })) {
                Ok(digest) => Measured { path, modified: at, digest },
                Err(e) => {
                    rows.push(json!({ "name": name, "error": e }));
                    continue;
                }
            },
        };
        rows.push(json!({ "name": name, "path": entry.path.to_string_lossy(), "level": entry.digest.level, "nodes": entry.digest.nodes.len(), "mainSkill": entry.digest.main_skill, "stats": entry.digest.stats }));
        kept.push(entry);
    }
    host.write_atomic(&cache, &serde_json::to_vec(&kept).map_err(|e| e.to_string())?)?;
    Ok(json!(rows))
}

/// Writes a new plan: from the character, the open build, a watchlist build or nothing. An existing file is never replaced.
pub fn new_plan(host: &dyn Host, builds: &Path, args: &Value) -> Result<Value, String> {
    let dir = project_dir(builds, args, "project")?;
    let name = file_name(text(args, "name").ok_or("name is required")?);
    if name.is_empty() {
        return Err("that name cannot be a file name".into());
    }
    let xml = match text(args, "from") {
        Some("character") => character(host)?.ok_or("sync your character first")?.xml,
        Some("reference") => {
            let refs = load(host)?;
            let file = refs.iter().find(|r| Some(r.id) == args["id"].as_u64()).and_then(|r| r.file.clone()).ok_or("that build has no file on the watchlist")?;
            std::fs::read_to_string(&file).map_err(|e| format!("{file}: {e}"))?
        }
        Some("blank") => borrow_with(host, || {
            host.engine("new_build", json!({ "name": name }))?;
            select_class(host, text(args, "className"), text(args, "ascendancy"))?;
            host.engine("set_level", json!({ "level": args["level"].as_u64().unwrap_or(1) })).map(|_| ())
        })?,
        _ => host.engine("save_build_xml", json!({}))?["xml"].as_str().ok_or("the open build could not be read")?.to_string(),
    };
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("{name}.xml"));
    let mut out = std::fs::OpenOptions::new().write(true).create_new(true).open(&path).map_err(|e| match e.kind() {
        std::io::ErrorKind::AlreadyExists => format!("there is already a plan called {name}"),
        _ => format!("{}: {e}", path.display()),
    })?;
    out.write_all(xml.as_bytes()).map_err(|e| e.to_string())?;
    Ok(json!({ "path": path.to_string_lossy() }))
}

/// The numbers of saved builds, each opened on an engine of its own, so that all of them are measured the same way, against the `boss` named. Empty without such an engine.
pub fn measure(work: &Work, args: &Value) -> Result<Value, String> {
    let builds = root(args).ok_or("builds is required")?;
    let Some(engine) = work.aside() else { return Ok(json!({})) };
    let mut out = serde_json::Map::new();
    for path in args["paths"].as_array().into_iter().flatten().filter_map(Value::as_str) {
        if !Path::new(path).starts_with(&builds) || path.contains("..") {
            continue;
        }
        let read = || -> Result<Value, String> {
            engine.engine("load_build_file", json!({ "path": path }))?;
            if let Some(boss) = text(args, "boss") {
                engine.engine("set_enemy", json!({ "boss": boss }))?;
            }
            let stats = engine.engine("get_overview_stats", json!({ "fields": args["fields"] }))?["stats"].take();
            let panel = engine.engine("panel_damage", json!({}))?;
            Ok(json!({ "stats": stats, "panel": panel["damage"], "boss": panel["boss"], "level": panel["level"] }))
        };
        // One damaged file leaves the others comparable.
        if let Ok(found) = read() {
            out.insert(path.to_string(), found);
        }
    }
    engine.engine("new_build", json!({}))?;
    Ok(Value::Object(out))
}
