//! The user's own builds: the character as it is in game, and the plans made from it, each a build file.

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
    let next = match at.map(|i| &all.list[i]).filter(|c| c.data == data) {
        Some(c) => Character { synced_at: now(), account: account.map(str::to_string), ..c.clone() },
        None => {
            let xml = work.import("import_character", json!({ "data": data, "name": name, "account": account }))?;
            let digest = digest::reference(work.engine(), json!({ "xml": xml, "label": name }))?;
            Character { name: name.into(), account: account.map(str::to_string), synced_at: now(), data: data.into(), xml, digest }
        }
    };
    if let Some(builds) = root(args) {
        write(host, &builds.join(CHARACTER).join(format!("{}.xml", file_name(name))), &next.xml)?;
    }
    all.active = at.unwrap_or(all.list.len());
    match at {
        Some(i) => all.list[i] = next,
        None => all.list.push(next),
    }
    keep(host, &all)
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
    borrow_with(host, || host.engine(method, params).map(|_| ()))
}

/// `borrow` on an engine nobody is looking at, so nothing has to be put back.
pub fn made_aside(host: &dyn Host, method: &str, params: Value) -> Result<String, String> {
    let made = host.engine(method, params).and_then(|_| host.engine("save_build_xml", json!({})));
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

/// Plan files with the character folder each is in; one directly in My plans belongs to nobody in particular.
fn plan_files(builds: &Path) -> Vec<(Option<String>, PathBuf)> {
    let dir = builds.join(PLANS);
    let mut found: Vec<(Option<String>, PathBuf)> = xml_files(&dir).into_iter().map(|p| (None, p)).collect();
    for sub in std::fs::read_dir(&dir).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.is_dir()) {
        let owner = sub.file_name().unwrap_or_default().to_string_lossy().into_owned();
        if owner != REMOVED {
            found.extend(xml_files(&sub).into_iter().map(|p| (Some(owner.clone()), p)));
        }
    }
    found
}

pub fn plans(builds: &Path) -> Vec<Value> {
    let mut found: Vec<(u64, Option<String>, PathBuf)> = plan_files(builds).into_iter().filter_map(|(o, p)| Some((modified(&p)?, o, p))).collect();
    found.sort_by_key(|(at, ..)| std::cmp::Reverse(*at));
    found.iter().map(|(at, owner, p)| json!({ "name": p.file_stem().unwrap_or_default().to_string_lossy(), "path": p.to_string_lossy(), "modified": at, "owner": owner })).collect()
}

/// The plan file `path` names, refusing anything that is not one.
fn plan_at(builds: &Path, args: &Value) -> Result<PathBuf, String> {
    let path = PathBuf::from(text(args, "path").ok_or("path is required")?);
    plan_files(builds).into_iter().map(|(_, p)| p).find(|p| *p == path).ok_or_else(|| "that plan is not in My plans".into())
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
    let old = plan_at(builds, args)?;
    let bin = builds.join(PLANS).join(REMOVED);
    std::fs::create_dir_all(&bin).map_err(|e| format!("{}: {e}", bin.display()))?;
    std::fs::rename(&old, free(&bin, &old.file_stem().unwrap_or_default().to_string_lossy())).map_err(|e| format!("{}: {e}", old.display()))?;
    Ok(Value::Null)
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
    for (_, path) in plan_files(builds) {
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
    let mut dir = builds.join(PLANS);
    if let Some(owner) = text(args, "owner").map(file_name).filter(|o| !o.is_empty()) {
        dir = dir.join(owner);
    }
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
