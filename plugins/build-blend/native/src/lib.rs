//! Reads reference builds through PoB's own comparison entries, keeps a digest of each, and counts what they share.

mod blend;
mod digest;
mod folder;
mod own;

use std::path::PathBuf;
use std::sync::Mutex;

use pobredux_plugin_api::{Game, Host, Dir, Plugin, ToolError, ToolOutput, ToolSpec};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

pub use blend::blend;
pub use digest::{Digest, Gem, Item, Skill, Stat};

pub struct BuildBlend;
pub static PLUGIN: BuildBlend = BuildBlend;

/// Held across every engine sequence: the comparison list it borrows is shared.
static LOCK: Mutex<()> = Mutex::new(());

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reference {
    pub id: u64,
    pub label: String,
    /// The link or file it came from; adding the same one again replaces it.
    #[serde(default)]
    pub source: String,
    pub on: bool,
    /// 1 to 5, the user's own rating; higher ones are listed first.
    #[serde(default = "lowest")]
    pub rank: u8,
    /// Its build file in the Watchlist folder.
    #[serde(default)]
    pub file: Option<String>,
    /// When that file was last read, in milliseconds since 1970.
    #[serde(default)]
    pub modified: u64,
    /// Which `FORMAT` the digest was read with; an older one is read again.
    #[serde(default)]
    pub format: u8,
    pub digest: Digest,
    /// Every part of the guide it came from, such as levelling and endgame.
    #[serde(default)]
    pub stages: Vec<Stage>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Stage {
    pub name: String,
    pub digest: Digest,
}

/// Raised when a digest starts to hold something older ones lack.
pub(crate) const FORMAT: u8 = 3;

fn lowest() -> u8 {
    1
}

fn store(host: &dyn Host) -> Result<PathBuf, String> {
    let name = match host.game() {
        Game::Poe1 => "poe1.json",
        Game::Poe2 => "poe2.json",
    };
    Ok(host.dir(Dir::Data)?.join(name))
}

fn load(host: &dyn Host) -> Result<Vec<Reference>, String> {
    let path = store(host)?;
    if !path.exists() {
        return Ok(Vec::new());
    }
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    serde_json::from_slice(&bytes).map_err(|e| format!("{}: {e}", path.display()))
}

fn save(host: &dyn Host, refs: &[Reference]) -> Result<(), String> {
    host.write_atomic(&store(host)?, &serde_json::to_vec(refs).map_err(|e| e.to_string())?)
}

fn text<'a>(args: &'a Value, key: &str) -> Option<&'a str> {
    args.get(key).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty())
}

fn id_of(args: &Value) -> Result<u64, String> {
    args.get("id").and_then(Value::as_u64).ok_or_else(|| "id is required".into())
}

/// A reference as the frontend reads it.
fn shown(r: &Reference) -> Value {
    json!({
        "id": r.id, "label": r.label, "source": r.source, "on": r.on, "rank": r.rank, "className": r.digest.class_name, "ascendancy": r.digest.ascendancy,
        "level": r.digest.level, "mainSkill": r.digest.main_skill, "treeVersion": r.digest.tree_version, "nodes": r.digest.nodes, "file": r.file,
        "modified": r.modified, "skills": r.digest.skills, "items": r.digest.items, "stats": r.digest.stats,
        "stages": r.stages.iter().map(|s| json!({ "name": s.name, "level": s.digest.level, "nodes": s.digest.nodes, "skills": s.digest.skills,
            "items": s.digest.items.iter().map(|i| json!({ "slot": i.slot, "name": i.name, "base": i.base, "rarity": i.rarity })).collect::<Vec<_>>() })).collect::<Vec<_>>(),
    })
}

fn state(host: &dyn Host) -> Result<Value, String> {
    let mut refs = load(host)?;
    refs.sort_by_key(|r| std::cmp::Reverse(r.rank));
    let mine = digest::open_build(host)?;
    let on: Vec<(u64, &Digest)> = refs.iter().filter(|r| r.on).map(|r| (r.id, &r.digest)).collect();
    let list: Vec<Value> = refs.iter().map(shown).collect();
    let points = host.engine("get_build", json!({}))?["points"].clone();
    let now = own::character(host)?.map(|c| {
        let mut v = json!(c.digest);
        v["name"] = json!(c.name);
        v["account"] = json!(c.account);
        v["syncedAt"] = json!(c.synced_at);
        v["sockets"] = json!(c.sockets());
        v
    });
    let characters: Vec<Value> = own::characters(host)?.list.iter().map(|c| json!({ "name": c.name, "account": c.account, "level": c.digest.level, "className": c.digest.class_name, "ascendancy": c.digest.ascendancy, "syncedAt": c.synced_at })).collect();
    Ok(json!({ "refs": list, "mine": mine, "blend": blend(&on, &mine), "points": { "main": points["max"], "ascendancy": points["ascMax"] }, "character": now, "characters": characters }))
}

fn ids(value: Option<&Value>) -> Result<Vec<i64>, String> {
    let list = value.and_then(Value::as_array).filter(|a| !a.is_empty()).ok_or("ids is required")?;
    list.iter().map(|v| v.as_i64().ok_or_else(|| "ids must be node ids".to_string())).collect()
}

/// Gives back exactly what `take` allocated. PoB's own undo would revert whatever was edited last, and has no first state on a new build.
fn untake(host: &dyn Host, path: &[i64]) -> Result<Value, String> {
    for id in path.iter().rev() {
        if host.engine("node_info", json!({ "id": id }))?["allocated"] == true {
            host.engine("dealloc_node", json!({ "id": id }))?;
        }
    }
    Ok(Value::Null)
}

/// What each path adds to the open build when taken whole, as shares of what the build has now. PoB works out both numbers; like its node power, they leave out the attribute a travel node lets the user choose.
fn gain(host: &dyn Host, args: &Value) -> Result<Value, String> {
    let paths: Vec<Vec<i64>> = args.get("paths").and_then(Value::as_array).ok_or("paths is required")?.iter().map(|p| ids(Some(p))).collect::<Result<_, _>>()?;
    let targets: Vec<i64> = paths.iter().filter_map(|p| p.last().copied()).collect();
    let dists: Vec<usize> = paths.iter().map(Vec::len).collect();
    let mut rows: Vec<Value> = targets.iter().map(|id| json!({ "id": id })).collect();
    for (key, stat) in [("damage", "CombinedDPS"), ("defence", "TotalEHP")] {
        let base = host.engine("power_stat_values", json!({ "stats": [stat] }))?["values"][stat].as_f64().filter(|b| *b > 0.0);
        let scored = host.engine("score_nodes", json!({ "phase": "path", "stat": stat, "ids": targets, "dists": dists, "paths": paths }))?;
        for row in &mut rows {
            let found = scored["nodes"].as_array().into_iter().flatten().find(|n| n["id"] == row["id"]).and_then(|n| n["p"].as_f64());
            row[key] = json!(base.zip(found).map(|(b, p)| p / b));
        }
    }
    Ok(json!(rows))
}

/// What each path adds to one stat of the open build, in that stat's own numbers.
fn stat_gain(host: &dyn Host, args: &Value) -> Result<Value, String> {
    let stat = text(args, "stat").ok_or("stat is required")?;
    let paths: Vec<Vec<i64>> = args.get("paths").and_then(Value::as_array).ok_or("paths is required")?.iter().map(|p| ids(Some(p))).collect::<Result<_, _>>()?;
    let targets: Vec<i64> = paths.iter().filter_map(|p| p.last().copied()).collect();
    let dists: Vec<usize> = paths.iter().map(Vec::len).collect();
    let scored = host.engine("score_nodes", json!({ "phase": "path", "stat": stat, "ids": targets, "dists": dists, "paths": paths }))?;
    Ok(json!(scored["nodes"].as_array().into_iter().flatten().map(|n| json!({ "id": n["id"], "value": n["p"] })).collect::<Vec<_>>()))
}

/// The newest Path of Building release, whose data the next app update can carry.
fn latest_data(host: &dyn Host) -> Result<Value, String> {
    let repo = match host.game() {
        Game::Poe1 => "PathOfBuilding",
        Game::Poe2 => "PathOfBuilding-PoE2",
    };
    let body = host.fetch(&format!("https://api.github.com/repos/PathOfBuildingCommunity/{repo}/releases/latest"), 1 << 20)?;
    let release: Value = serde_json::from_slice(&body).map_err(|e| e.to_string())?;
    let version = release["tag_name"].as_str().ok_or("the release has no version")?;
    Ok(json!({ "version": version.trim_start_matches('v'), "date": release["published_at"] }))
}

/// Puts the blend on a new tree, so the tree that was open stays in the build's list.
fn new_tree(host: &dyn Host, args: &Value) -> Result<Value, String> {
    let paths: Vec<Vec<i64>> =
        args.get("paths").and_then(Value::as_array).ok_or("paths is required")?.iter().map(|p| ids(Some(p))).collect::<Result<_, _>>()?;
    let before = host.engine("list_specs", json!({}))?["activeSpec"].clone();
    let made = host.engine("create_spec", json!({ "title": text(args, "title").unwrap_or("Blend") }))?["activeSpec"].clone();
    let fill = || -> Result<(), String> {
        select_class(host, text(args, "className"), text(args, "ascendancy"))?;
        for path in &paths {
            host.engine("alloc_trace", json!({ "ids": path }))?;
        }
        Ok(())
    };
    if let Err(e) = fill() {
        host.engine("delete_spec", json!({ "index": made }))?;
        host.engine("select_spec", json!({ "index": before }))?;
        return Err(e);
    }
    Ok(json!({ "index": made }))
}

fn select_class(host: &dyn Host, class: Option<&str>, ascendancy: Option<&str>) -> Result<(), String> {
    let Some(class) = class else { return Ok(()) };
    let listed = host.engine("list_classes", json!({}))?;
    let found = listed["classes"].as_array().and_then(|c| c.iter().find(|c| c["name"] == class)).ok_or_else(|| format!("no class {class}"))?;
    let mut params = json!({ "classId": found["id"] });
    if let Some(name) = ascendancy {
        let asc = found["ascendancies"].as_array().and_then(|a| a.iter().find(|a| a["name"] == name)).ok_or_else(|| format!("no ascendancy {name}"))?;
        params["ascendClassId"] = asc["id"].clone();
    }
    host.engine("select_class", params).map(|_| ())
}

fn missing_passives(host: &dyn Host, blend: &Value, share: f64) -> Vec<Value> {
    let builds = blend["treeBuilds"].as_f64().unwrap_or(0.0);
    let Some(nodes) = blend["nodes"].as_array() else { return Vec::new() };
    let mut out: Vec<Value> = nodes
        .iter()
        .filter(|n| n["mine"] == false && n["count"].as_f64().unwrap_or(0.0) >= share * builds)
        .filter_map(|n| {
            let info = host.engine("node_info", json!({ "id": n["id"] })).ok()?;
            matches!(info["type"].as_str(), Some("Notable" | "Keystone"))
                .then(|| json!({ "id": n["id"], "name": info["name"], "type": info["type"], "builds": n["count"], "stats": info["stats"] }))
        })
        .collect();
    out.sort_by_key(|n| std::cmp::Reverse(n["builds"].as_u64()));
    out
}

impl Plugin for BuildBlend {
    fn id(&self) -> &'static str {
        "build-blend"
    }

    fn command(&self, host: &dyn Host, name: &str, args: Value) -> Result<Value, String> {
        let work = own::Work::new(host);
        // On an engine of its own a guide touches neither the list nor the open build, so nothing else has to wait for it.
        if name == "read" && work.is_aside() {
            return folder::read(&work, &args).map(|r| shown(&r));
        }
        let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        match name {
            "state" => state(host),
            "add" => {
                folder::add(host, &work, &args)?;
                state(host)
            }
            "read" => folder::read(&work, &args).map(|r| shown(&r)),
            "remove" => {
                folder::remove(host, id_of(&args)?)?;
                state(host)
            }
            "rename" => {
                folder::rename(host, id_of(&args)?, text(&args, "label").ok_or("label is required")?)?;
                state(host)
            }
            "scan" => {
                let problems = match folder::root(&args) {
                    Some(builds) => folder::scan(host, &work, &builds)?,
                    None => Vec::new(),
                };
                let mut now = state(host)?;
                now["problems"] = json!(problems);
                Ok(now)
            }
            "folder" => Ok(json!(folder::make(&folder::root(&args).ok_or("builds is required")?)?.to_string_lossy())),
            "gain" => gain(host, &args),
            "stat_gain" => stat_gain(host, &args),
            "history" => own::history(host),
            "latest_data" => latest_data(host),
            "toggle" => {
                let id = id_of(&args)?;
                let mut refs = load(host)?;
                let found = refs.iter_mut().find(|r| r.id == id).ok_or("that build is no longer in the blend")?;
                found.on = !found.on;
                save(host, &refs)?;
                state(host)
            }
            "rank" => {
                let id = id_of(&args)?;
                let rank = args.get("rank").and_then(Value::as_u64).filter(|r| (1..=5).contains(r)).ok_or("rank must be 1 to 5")?;
                let mut refs = load(host)?;
                refs.iter_mut().find(|r| r.id == id).ok_or("that build is no longer in the blend")?.rank = rank as u8;
                save(host, &refs)?;
                state(host)
            }
            "only" => {
                let id = id_of(&args)?;
                let mut refs = load(host)?;
                refs.iter_mut().for_each(|r| r.on = r.id == id);
                save(host, &refs)?;
                state(host)
            }
            "toggle_all" => {
                let on = args.get("on").and_then(Value::as_bool).ok_or("on is required")?;
                let mut refs = load(host)?;
                refs.iter_mut().for_each(|r| r.on = on);
                save(host, &refs)?;
                state(host)
            }
            "sync" => {
                own::sync(host, &work, &args)?;
                state(host)
            }
            "pick_character" => {
                own::pick(host, &args)?;
                state(host)
            }
            "forget_character" => {
                own::forget(host, &args)?;
                state(host)
            }
            "rename_plan" => own::rename_plan(&folder::root(&args).ok_or("builds is required")?, &args),
            "remove_plan" => own::remove_plan(&folder::root(&args).ok_or("builds is required")?, &args),
            "move_plan" => own::move_plan(&folder::root(&args).ok_or("builds is required")?, &args),
            "projects" => Ok(own::projects(&folder::root(&args).ok_or("builds is required")?, &args)),
            "new_project" => own::new_project(&folder::root(&args).ok_or("builds is required")?, &args),
            "rename_project" => own::rename_project(&folder::root(&args).ok_or("builds is required")?, &args),
            "remove_project" => own::remove_project(&folder::root(&args).ok_or("builds is required")?, &args),
            "plans" => Ok(json!(own::plans(&folder::root(&args).ok_or("builds is required")?))),
            "new_plan" => own::new_plan(host, &folder::root(&args).ok_or("builds is required")?, &args),
            "plan_stats" => own::plan_stats(host, &work, &folder::root(&args).ok_or("builds is required")?),
            "take" => host.engine("alloc_trace", json!({ "ids": ids(args.get("ids"))? })).map(|_| Value::Null),
            "untake" => untake(host, &ids(args.get("ids"))?),
            "new_tree" => new_tree(host, &args),
            _ => Err(format!("build-blend has no command {name}")),
        }
    }

    fn tools(&self, _game: Game) -> Vec<ToolSpec> {
        vec![ToolSpec {
            name: "get_build_blend",
            description: "The average of the reference builds in the Watchlists tab, next to the open build. `skills`, `gear` and `passives` say how many of the `builds` use each pick (`by` lists ids in `references`) and whether the open build has it (`mine`); `rank` is the user's 1 to 5 rating, 5 being best; `stats` gives lowest, median and highest. `missingPassives` names notables and keystones that at least `min_share` of `buildsOnThisTree` take and the open build lacks. `inGame` is the last synced character, or null. Popular is not better: check a pick against the open build before recommending it.".into(),
            schema: json!({
                "type": "object",
                "properties": { "min_share": { "type": "number", "minimum": 0, "maximum": 1, "description": "Share of builds that must agree on a passive. Default 0.5." } },
                "additionalProperties": false
            }),
            read_only: true,
            idempotent: true,
            open_world: false,
            assistant: true,
        }]
    }

    fn call_tool(&self, host: &dyn Host, name: &str, args: Map<String, Value>) -> Result<ToolOutput, ToolError> {
        if name != "get_build_blend" {
            return Err(ToolError::Invalid(format!("unknown tool {name}")));
        }
        let share = match args.get("min_share") {
            None | Some(Value::Null) => 0.5,
            Some(v) => v.as_f64().filter(|s| (0.0..=1.0).contains(s)).ok_or_else(|| ToolError::Invalid("min_share must be between 0 and 1".into()))?,
        };
        let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let state = state(host).map_err(ToolError::Failed)?;
        let blend = &state["blend"];
        if blend["builds"] == 0 {
            return Err(ToolError::Failed("no reference builds yet; the user adds them in the Watchlists tab".into()));
        }
        let refs: Vec<Value> = state["refs"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|r| r["on"] == true)
            .map(|r| json!({ "id": r["id"], "rank": r["rank"], "label": r["label"], "source": r["source"], "className": r["className"], "ascendancy": r["ascendancy"], "level": r["level"], "mainSkill": r["mainSkill"] }))
            .collect();
        let mut in_game = state["character"].clone();
        if let Some(c) = in_game.as_object_mut() {
            c.remove("nodes");
        }
        Ok(ToolOutput {
            value: json!({
                "builds": blend["builds"], "buildsOnThisTree": blend["treeBuilds"], "references": refs, "skills": blend["skills"], "gear": blend["gear"], "stats": blend["stats"],
                "missingPassives": missing_passives(host, blend, share), "inGame": in_game,
            }),
            changed: false,
        })
    }

    fn guide(&self, _game: Game) -> Option<&'static str> {
        Some("### Watchlists\n\nThe left column holds the user's accounts, characters and plans (the open build is one of those; versions are files in My plans). The Watchlists tab holds other people's builds. The Skill tree, Skills and Items tabs can lay the ticked ones over the open build, and My build on the right edits the plan. `get_build_blend` reads the same data.")
    }
}
