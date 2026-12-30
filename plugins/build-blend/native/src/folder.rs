//! The user's build files, laid out so the folder makes sense in Explorer: `My character`, `My plans` and `Watchlist` inside the builds folder.

use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use pobredux_plugin_api::Host;
use serde_json::{json, Value};

use crate::own::Work;
use crate::{digest, load, lowest, save, text, Reference, Stage, FORMAT};

pub const CHARACTER: &str = "My character";
pub const PLANS: &str = "My plans";
pub const WATCHLIST: &str = "Watchlist";
/// Builds taken off the watchlist go here, so nothing is lost by a click.
pub const REMOVED: &str = "Removed";

/// The builds folder the frontend passes, or none in a call that keeps no files.
pub fn root(args: &Value) -> Option<PathBuf> {
    text(args, "builds").map(PathBuf::from)
}

pub fn file_name(name: &str) -> String {
    let clean: String = name.chars().map(|c| if c.is_control() || r#"\/:*?"<>|"#.contains(c) { '-' } else { c }).take(100).collect();
    clean.trim_matches(['.', ' ']).to_string()
}

pub fn modified(path: &Path) -> Option<u64> {
    Some(path.metadata().ok()?.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64)
}

pub fn xml_files(dir: &Path) -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> =
        std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.is_file() && p.extension().is_some_and(|x| x.eq_ignore_ascii_case("xml"))).collect();
    found.sort();
    found
}

pub fn free(dir: &Path, stem: &str) -> PathBuf {
    let stem = if stem.is_empty() { "Build" } else { stem };
    (1..).map(|n| dir.join(if n == 1 { format!("{stem}.xml") } else { format!("{stem} ({n}).xml") })).find(|p| !p.exists()).expect("a free name")
}

pub fn write(host: &dyn Host, path: &Path, xml: &str) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    host.write_atomic(path, xml.as_bytes())
}

/// Makes the three folders and returns one of them, for the file manager to point at.
pub fn make(builds: &Path) -> Result<PathBuf, String> {
    for name in [CHARACTER, PLANS, WATCHLIST] {
        std::fs::create_dir_all(builds.join(name)).map_err(|e| format!("{}: {e}", builds.join(name).display()))?;
    }
    Ok(builds.join(PLANS))
}

/// The build XML behind whatever the user gave.
pub fn xml_of(work: &Work, args: &Value, label: &str) -> Result<String, String> {
    let (key, value) = ["xml", "code", "url", "path", "planner", "maxroll"].into_iter().find_map(|k| text(args, k).map(|v| (k, v))).ok_or("a build code, XML, file or plan is required")?;
    let read = |path: &str| std::fs::read_to_string(path).map_err(|e| format!("{path}: {e}"));
    let planner = |plan: &str| work.import("import_game_build", json!({ "json": plan, "name": label, "stages": false }));
    let decoded = |code: &str| work.engine().engine("code_xml", json!({ "code": code }))?["xml"].as_str().map(str::to_string).ok_or_else(|| "that is not a build code".to_string());
    match key {
        "xml" => Ok(value.into()),
        "code" => decoded(value),
        "url" => {
            if !value.starts_with("https://") {
                return Err("only https links can be read".into());
            }
            let body = String::from_utf8(work.host.fetch(value, 4 << 20)?).map_err(|_| "that link is not a build code")?;
            let body = body.trim();
            if body.starts_with("<PathOfBuilding") || body.starts_with("<?xml") {
                Ok(body.into())
            } else if body.len() > 100 && body.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_+/=".contains(&b)) {
                decoded(body)
            } else {
                Err("that link is not a build code".into())
            }
        }
        "path" if value.to_ascii_lowercase().ends_with(".build") => planner(&read(value)?),
        "path" => read(value),
        "planner" => planner(value),
        _ => work.import("import_maxroll_planner", json!({ "json": value, "name": label, "profile": args["profile"] })),
    }
}

fn stages(work: &Work, args: &Value) -> Vec<Stage> {
    let mut stages = Vec::new();
    for s in args["stages"].as_array().into_iter().flatten() {
        let name = text(s, "name").unwrap_or("Build");
        // One unreadable part must not cost the user the rest of the guide.
        if let Ok(digest) = xml_of(work, s, name).and_then(|xml| digest::reference(work.engine(), json!({ "xml": xml, "label": name }))) {
            stages.push(Stage { name: name.into(), digest });
        }
    }
    stages
}

/// Reads a build the way `add` does, without putting it on the watchlist or on disk.
pub fn read(work: &Work, args: &Value) -> Result<Reference, String> {
    let label = text(args, "label").unwrap_or("Build").to_string();
    let source = text(args, "source").unwrap_or_default().to_string();
    let xml = xml_of(work, args, &label)?;
    let digest = digest::measured(work.engine(), json!({ "xml": xml, "label": label }), &format!("{label} {source}"))?;
    Ok(Reference { id: 0, label, source, on: true, rank: lowest(), file: None, modified: 0, format: FORMAT, digest, stages: stages(work, args) })
}

pub fn add(host: &dyn Host, work: &Work, args: &Value) -> Result<(), String> {
    let mut refs = load(host)?;
    let label = text(args, "label").unwrap_or("Build").to_string();
    let source = text(args, "source").or(text(args, "path")).unwrap_or_default().to_string();
    let xml = xml_of(work, args, &label)?;
    let digest = digest::measured(work.engine(), json!({ "xml": xml, "label": label }), &format!("{label} {source}"))?;
    let known = refs.iter().position(|r| !source.is_empty() && r.source == source);
    if let Some(twin) = refs.iter().enumerate().find(|(i, r)| Some(*i) != known && r.digest.same_build(&digest)) {
        return Err(format!("that is the same build as {}", twin.1.label));
    }
    let stages = stages(work, args);
    let mut at = known.and_then(|i| refs[i].file.clone()).map(PathBuf::from);
    if let Some(builds) = root(args) {
        let path = at.take().unwrap_or_else(|| free(&builds.join(WATCHLIST), &file_name(&label)));
        write(host, &path, &xml)?;
        at = Some(path);
    }
    let modified = at.as_deref().and_then(modified).unwrap_or(0);
    let file = at.map(|p| p.to_string_lossy().into_owned());
    match known {
        Some(i) => refs[i] = Reference { label, digest, file, modified, format: FORMAT, stages, ..refs[i].clone() },
        None => {
            let id = next_id(&refs);
            refs.push(Reference { id, label, source, on: true, rank: lowest(), file, modified, format: FORMAT, digest, stages });
        }
    }
    save(host, &refs)
}

/// Renames a build and its file, so the folder reads the same as the app.
pub fn rename(host: &dyn Host, id: u64, label: &str) -> Result<(), String> {
    let mut refs = load(host)?;
    let found = refs.iter_mut().find(|r| r.id == id).ok_or("that build is no longer on the watchlist")?;
    if found.label == label {
        return Ok(());
    }
    if let Some(old) = found.file.as_deref().map(PathBuf::from).filter(|p| p.is_file()) {
        let stem = file_name(label);
        if stem.is_empty() {
            return Err("that name cannot be a file name".into());
        }
        if old.file_stem().is_none_or(|s| s.to_string_lossy() != stem) {
            let new = free(old.parent().ok_or("the build file has no folder")?, &stem);
            std::fs::rename(&old, &new).map_err(|e| format!("{}: {e}", old.display()))?;
            let new = new.to_string_lossy().into_owned();
            if found.source == old.to_string_lossy() {
                found.source = new.clone();
            }
            found.file = Some(new);
        }
    }
    found.label = label.to_string();
    save(host, &refs)
}

fn next_id(refs: &[Reference]) -> u64 {
    refs.iter().map(|r| r.id).max().unwrap_or(0) + 1
}

pub fn remove(host: &dyn Host, id: u64) -> Result<(), String> {
    let mut refs = load(host)?;
    if let Some(path) = refs.iter().find(|r| r.id == id).and_then(|r| r.file.as_deref()).map(Path::new).filter(|p| p.is_file()) {
        let bin = path.parent().ok_or("the build file has no folder")?.join(REMOVED);
        std::fs::create_dir_all(&bin).map_err(|e| format!("{}: {e}", bin.display()))?;
        let stem = path.file_stem().unwrap_or_default().to_string_lossy();
        std::fs::rename(path, free(&bin, &stem)).map_err(|e| format!("{}: {e}", path.display()))?;
    }
    refs.retain(|r| r.id != id);
    save(host, &refs)
}

/// Follows what the user did to the Watchlist folder outside the app. Returns the files that could not be read.
pub fn scan(host: &dyn Host, work: &Work, builds: &Path) -> Result<Vec<String>, String> {
    let dir = builds.join(WATCHLIST);
    // Without the folder, such as on a drive that is not connected, the list stays as it was.
    if !dir.is_dir() {
        return Ok(Vec::new());
    }
    let mut refs = load(host)?;
    let mut problems = Vec::new();
    let mut changed = false;
    for path in xml_files(&dir) {
        let at = modified(&path).unwrap_or(0);
        let known = refs.iter().position(|r| r.file.as_deref().is_some_and(|f| Path::new(f) == path));
        if known.is_some_and(|i| refs[i].modified == at && refs[i].format == FORMAT) {
            continue;
        }
        let label = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
        let file = path.to_string_lossy().into_owned();
        let digest = match digest::measured(work.engine(), json!({ "path": file, "label": label }), &format!("{label} {}", known.map_or("", |i| refs[i].source.as_str()))) {
            Ok(d) => d,
            Err(e) => {
                problems.push(format!("{label}: {e}"));
                continue;
            }
        };
        changed = true;
        // A renamed file is the same build, so it keeps its rating.
        let renamed = || refs.iter().position(|r| r.digest.same_build(&digest) && r.file.as_deref().is_none_or(|f| !Path::new(f).is_file()));
        match known.or_else(renamed) {
            Some(i) => {
                if known.is_none() {
                    refs[i].label = label;
                }
                refs[i].file = Some(file);
                refs[i].modified = at;
                refs[i].format = FORMAT;
                refs[i].digest = digest;
            }
            None => {
                let id = next_id(&refs);
                refs.push(Reference { id, label, source: file.clone(), on: true, rank: lowest(), file: Some(file), modified: at, format: FORMAT, digest, stages: Vec::new() });
            }
        }
    }
    let before = refs.len();
    refs.retain(|r| r.file.as_deref().is_none_or(|f| Path::new(f).is_file()));
    if changed || refs.len() != before {
        save(host, &refs)?;
    }
    Ok(problems)
}
