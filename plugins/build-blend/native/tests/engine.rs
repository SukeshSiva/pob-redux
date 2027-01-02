use std::path::{Path, PathBuf};
use std::sync::{mpsc, Mutex};

use pob_engine::{Engine, EngineConfig};
use pobredux_plugin_api::{Dir, Game, Host, Plugin};
use pobredux_plugin_build_blend::PLUGIN;
use serde_json::{json, Value};

type Call = (String, Value, mpsc::Sender<Result<Value, String>>);

/// The engine is bound to one thread, so calls are sent to it as the app does.
struct EngineHost {
    calls: Mutex<mpsc::Sender<Call>>,
    dir: PathBuf,
}

impl Host for EngineHost {
    fn game(&self) -> Game {
        Game::Poe2
    }
    fn engine(&self, method: &str, params: Value) -> Result<Value, String> {
        let (tx, rx) = mpsc::channel();
        self.calls.lock().unwrap().send((method.to_string(), params, tx)).unwrap();
        rx.recv().unwrap()
    }
    fn dir(&self, _: Dir) -> Result<PathBuf, String> {
        Ok(self.dir.clone())
    }
    fn download(&self, _: &str, _: &Path, _: u64, _: &str) -> Result<(), String> {
        Err("no downloads".into())
    }
    fn fetch(&self, _: &str, _: u64) -> Result<Vec<u8>, String> {
        Err("no network".into())
    }
    fn write_atomic(&self, path: &Path, bytes: &[u8]) -> Result<(), String> {
        std::fs::write(path, bytes).map_err(|e| e.to_string())
    }
    fn emit(&self, _: &str, _: Value) {}
}

fn boot(name: &str) -> Option<EngineHost> {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../src-tauri/resources/pob");
    if !root.join("Launch.lua").is_file() {
        eprintln!("skipping: no PoB data (run pob-sync)");
        return None;
    }
    let dir = std::env::temp_dir().join(format!("pobredux-build-blend-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let (calls, queue) = mpsc::channel::<Call>();
    let user_dir = dir.join("user");
    std::thread::spawn(move || {
        let engine = Engine::boot(EngineConfig { pob_root: root, user_dir, cache_dir: None, data_dir: None }).unwrap();
        for (method, params, reply) in queue {
            let _ = reply.send(engine.call(&method, &params).map_err(|e| e.to_string()));
        }
    });
    Some(EngineHost { calls: Mutex::new(calls), dir })
}

fn call(host: &EngineHost, method: &str, params: Value) -> Value {
    host.engine(method, params).unwrap_or_else(|e| panic!("{method}: {e}"))
}

fn command(host: &EngineHost, name: &str, args: Value) -> Value {
    PLUGIN.command(host, name, args).unwrap_or_else(|e| panic!("{name}: {e}"))
}

fn allocated(host: &EngineHost) -> Vec<i64> {
    call(host, "get_tree_state", json!({}))["allocatedNodes"].as_array().unwrap().iter().filter_map(Value::as_i64).collect()
}

const RING: &str = "Rarity: RARE\nTest Loop\nIron Ring\nImplicits: 0\n+50 to maximum Life";

/// A build with a ring, a linked Fireball and the shortest path to some notable; returns its XML and that path.
fn source(host: &EngineHost) -> (String, Vec<i64>) {
    call(host, "new_build", json!({ "name": "Source" }));
    call(host, "equip_item_raw", json!({ "text": RING, "slot": "Ring 1" }));
    let group = call(host, "add_socket_group", json!({}))["groupIndex"].clone();
    call(host, "add_gem", json!({ "groupIndex": group, "nameSpec": "Fireball" }));
    let start = allocated(host);
    let first = (1..70000).find(|id| {
        host.engine("alloc_cost", json!({ "id": id })).is_ok_and(|c| c["blocked"].is_null())
            && host.engine("node_info", json!({ "id": id })).is_ok_and(|n| n["type"] == "Notable" && n["ascendancyName"].is_null())
            && host.engine("alloc_node", json!({ "id": id })).is_ok()
            && allocated(host).len() > start.len()
    });
    first.expect("a notable to take");
    let path = allocated(host).into_iter().filter(|id| !start.contains(id)).collect();
    (call(host, "save_build_xml", json!({}))["xml"].as_str().unwrap().to_string(), path)
}

#[test]
fn a_reference_is_read_and_the_compare_tab_keeps_its_builds() {
    let Some(host) = boot("read") else { return };
    let (xml, path) = source(&host);
    call(&host, "new_build", json!({ "name": "Mine" }));
    call(&host, "compare_add", json!({ "xml": xml, "label": "Tab" }));
    let (list, build) = (call(&host, "compare_list", json!({})), call(&host, "get_build", json!({})));

    let state = command(&host, "add", json!({ "xml": xml, "label": "Source" }));
    assert_eq!(call(&host, "compare_list", json!({})), list);
    assert_eq!(call(&host, "get_build", json!({})), build);

    let blend = &state["blend"];
    assert_eq!((&blend["builds"], &blend["treeBuilds"]), (&json!(1), &json!(1)));
    let missing: Vec<i64> = blend["nodes"].as_array().unwrap().iter().filter(|n| n["mine"] == false).filter_map(|n| n["id"].as_i64()).collect();
    assert_eq!(missing.len(), path.len());
    assert!(path.iter().all(|id| missing.contains(id)));
    assert_eq!(blend["skills"][0]["name"], "Fireball");
    assert_eq!(blend["gear"], json!([{ "slot": "Ring", "name": "Iron Ring", "unique": false, "count": 1, "by": [1], "mine": false }]));
    assert!(blend["stats"].as_array().unwrap().iter().any(|s| s["stat"] == "Life" && s["median"].as_f64() > s["mine"].as_f64()));

    assert!(PLUGIN.command(&host, "add", json!({ "xml": xml, "label": "Twin", "source": "elsewhere" })).unwrap_err().contains("same build"));
    assert!(PLUGIN.command(&host, "add", json!({ "xml": "<nonsense/>" })).is_err());
    assert_eq!(call(&host, "compare_list", json!({})), list);

    let id = state["refs"][0]["id"].clone();
    let tick = |on: bool, rank: u64| PLUGIN.command(&host, "ticks", json!({ "list": [{ "id": id, "on": on, "rank": rank }, { "id": 999, "on": true, "rank": 1 }] }));
    assert_eq!(state["refs"][0]["rank"], 1);
    for _ in 0..2 {
        // Sent twice it is still off: a repeat must never flip it back.
        assert_eq!(tick(false, 5).unwrap()["blend"]["builds"], 0);
    }
    assert_eq!(command(&host, "state", Value::Null)["refs"][0]["rank"], 5);
    assert!(tick(true, 6).is_err());
    assert_eq!(tick(true, 5).unwrap()["blend"]["builds"], 1);
    assert_eq!(command(&host, "remove", json!({ "id": id }))["refs"], json!([]));
    let _ = std::fs::remove_dir_all(&host.dir);
}

#[test]
fn a_path_is_taken_and_undone_and_a_new_tree_leaves_the_old_one() {
    let Some(host) = boot("take") else { return };
    let (_, path) = source(&host);
    call(&host, "new_build", json!({ "name": "Mine" }));
    let start = allocated(&host);
    let ordered = {
        let mut left = path.clone();
        let mut out: Vec<i64> = Vec::new();
        while !left.is_empty() {
            let at = left.iter().position(|id| call(&host, "alloc_cost", json!({ "id": id }))["main"] == out.len() + 1).expect("a chain");
            out.push(left.remove(at));
        }
        out
    };
    command(&host, "take", json!({ "ids": ordered }));
    assert_eq!(allocated(&host).len(), start.len() + path.len());
    command(&host, "untake", json!({ "ids": ordered }));
    assert_eq!(allocated(&host), start);

    let class = call(&host, "get_build", json!({}))["className"].clone();
    command(&host, "new_tree", json!({ "title": "Blend", "className": class, "paths": [ordered] }));
    let specs = call(&host, "list_specs", json!({}));
    assert_eq!((specs["specs"].as_array().unwrap().len(), &specs["specs"][1]["title"]), (2, &json!("Blend")));
    assert_eq!(allocated(&host).len(), start.len() + path.len());

    assert!(PLUGIN.command(&host, "new_tree", json!({ "title": "Broken", "paths": [[ordered.last().unwrap(), 1]] })).is_err());
    let after = call(&host, "list_specs", json!({}));
    assert_eq!((after["specs"].as_array().unwrap().len(), &after["activeSpec"]), (2, &specs["activeSpec"]));
    let _ = std::fs::remove_dir_all(&host.dir);
}

#[test]
fn a_sync_leaves_the_open_plan_as_it_was_and_plans_are_never_replaced() {
    let Some(host) = boot("own") else { return };
    let (xml, path) = source(&host);
    // PoB fills in blank defaults the first time it loads a build, so start from one it has loaded.
    call(&host, "load_build_xml", json!({ "xml": xml, "name": "Mine", "unsaved": true }));
    let before = (call(&host, "save_build_xml", json!({})), allocated(&host));
    let character = json!({
        "name": "Tester", "class": "Ranger", "league": "Standard", "level": 12, "equipment": [], "jewels": [], "skills": [],
        "passives": { "hashes": [], "specialisations": {}, "skill_overrides": {}, "jewel_data": {} }
    });
    let sync = |data: &str| PLUGIN.command(&host, "sync", json!({ "name": "Tester", "data": data }));

    let state = sync(&character.to_string()).unwrap();
    assert_eq!((&state["character"]["name"], &state["character"]["level"]), (&json!("Tester"), &json!(12)));
    assert_eq!((call(&host, "save_build_xml", json!({})), allocated(&host)), before);
    assert_eq!(state["mine"]["nodes"].as_array().unwrap().len(), before.1.len());
    assert!(before.1.len() > path.len());

    assert!(sync("{}").is_err());
    assert_eq!((call(&host, "save_build_xml", json!({})), allocated(&host)), before);
    assert_eq!(command(&host, "state", json!({}))["character"]["level"], 12);

    // The same reading again is no news; a level more is, next to what was there before it.
    sync(&character.to_string()).unwrap();
    let levels = || command(&host, "history", json!({})).as_array().unwrap().iter().map(|p| p["level"].as_u64().unwrap()).collect::<Vec<_>>();
    assert_eq!(levels(), [12]);
    let mut grown = character.clone();
    grown["level"] = json!(13);
    sync(&grown.to_string()).unwrap();
    assert_eq!(levels(), [12, 13]);
    sync(&character.to_string()).unwrap();
    assert_eq!(levels(), [12, 13, 12]);

    let life = command(&host, "stat_gain", json!({ "stat": "Life", "paths": [path[..1]] }));
    assert_eq!((life.as_array().unwrap().len(), &life[0]["id"]), (1, &json!(path[0])));

    // PoB has no ranking by resistance, but a goal can be one.
    let fire = command(&host, "stat_gain", json!({ "stat": "FireResist", "paths": [path[..1]] }));
    assert_eq!(fire[0]["value"].as_f64(), Some(0.0));

    let planner = json!({ "name": "Stage", "ascendancy": "Ranger1", "passives": [], "skills": [], "inventory_slots": [] }).to_string();
    let state = command(&host, "add", json!({ "planner": planner, "label": "Guide", "source": "guide" }));
    assert_eq!((&state["refs"][0]["label"], &state["refs"][0]["className"]), (&json!("Guide"), &json!("Ranger")));
    assert_eq!((call(&host, "save_build_xml", json!({})), allocated(&host)), before);

    let builds = host.dir.join("Builds");
    let dir = builds.join("My plans");
    let made = command(&host, "new_plan", json!({ "builds": builds, "name": "Bleed: v1", "from": "character" }));
    assert!(made["path"].as_str().unwrap().ends_with("Bleed- v1.xml"));
    command(&host, "new_plan", json!({ "builds": builds, "name": "v2", "from": "open" }));
    assert!(PLUGIN.command(&host, "new_plan", json!({ "builds": builds, "name": "v2", "from": "character" })).unwrap_err().contains("already"));
    assert_eq!(std::fs::read_to_string(dir.join("v2.xml")).unwrap(), before.0["xml"].as_str().unwrap());
    assert_eq!(command(&host, "plans", json!({ "builds": builds })).as_array().unwrap().len(), 2);
    let measured = command(&host, "plan_stats", json!({ "builds": builds }));
    assert_eq!((&measured[0]["name"], &measured[0]["level"]), (&json!("Bleed- v1"), &json!(12)));
    assert_eq!(command(&host, "plan_stats", json!({ "builds": builds })), measured);
    let opened = call(&host, "load_build_file", json!({ "path": made["path"] }));
    assert_eq!((&opened["level"], &opened["className"]), (&json!(12), &json!("Ranger")));
    let _ = std::fs::remove_dir_all(&host.dir);
}

#[test]
fn the_strongest_skill_is_found_without_touching_the_build() {
    let Some(host) = boot("strongest") else { return };
    call(&host, "new_build", json!({ "name": "Mine" }));
    let add = |name: &str| {
        let group = call(&host, "add_socket_group", json!({}))["groupIndex"].clone();
        call(&host, "add_gem", json!({ "groupIndex": group, "nameSpec": name }));
        group
    };
    let all = [add("Lightning Arrow"), add("Fireball")];
    call(&host, "set_main_skill", json!({ "index": all[0] }));
    let before = call(&host, "get_skills", json!({}));
    let found = call(&host, "skill_damage", json!({}));
    assert_eq!(call(&host, "get_skills", json!({})), before);
    let damage = || call(&host, "power_stat_values", json!({ "stats": ["CombinedDPS"] }))["values"]["CombinedDPS"].as_f64().unwrap();
    let mut best = (Value::Null, 0.0);
    for group in &all {
        call(&host, "set_main_skill", json!({ "index": group }));
        let real = damage();
        let said = found["damage"].as_array().unwrap().iter().find(|d| &d["index"] == group).unwrap()["damage"].as_f64().unwrap();
        assert!((said - real).abs() <= real * 0.001, "{group}: said {said}, is {real}");
        if real > best.1 {
            best = (group.clone(), real);
        }
    }
    assert_eq!(found["best"], best.0);
    call(&host, "set_main_skill", json!({ "index": all[0] }));
    call(&host, "skill_damage", json!({ "pick": true }));
    assert_eq!(damage(), best.1);
    let _ = std::fs::remove_dir_all(&host.dir);
}

#[test]
fn a_support_is_measured_on_the_skill_it_goes_into() {
    let Some(host) = boot("support") else { return };
    call(&host, "new_build", json!({ "name": "Mine" }));
    let add = |name: &str| {
        let group = call(&host, "add_socket_group", json!({}))["groupIndex"].clone();
        call(&host, "add_gem", json!({ "groupIndex": group, "nameSpec": name }));
        group
    };
    let (main, other) = (add("Lightning Arrow"), add("Fireball"));
    call(&host, "set_main_skill", json!({ "index": main }));
    let damage = || call(&host, "power_stat_values", json!({ "stats": ["CombinedDPS"] }))["values"]["CombinedDPS"].as_f64().unwrap();
    let before = (damage(), call(&host, "get_skills", json!({})));

    let found = call(&host, "gem_search", json!({ "groupIndex": other, "onlySupports": true, "validOnly": true, "limit": 60 }))["gems"].clone();
    let ids: Vec<&str> = found.as_array().unwrap().iter().filter_map(|g| g["gemId"].as_str()).collect();
    let gains = call(&host, "support_gains", json!({ "groupIndex": other, "gemIds": ids }))["gains"].clone();
    assert_eq!((damage(), call(&host, "get_skills", json!({}))), before);

    let (best, gain) = gains.as_object().unwrap().iter().map(|(id, g)| (id, g.as_f64().unwrap())).max_by(|a, b| a.1.total_cmp(&b.1)).unwrap();
    assert!(gain > 0.0);
    call(&host, "set_main_skill", json!({ "index": other }));
    let bare = damage();
    call(&host, "add_gem", json!({ "groupIndex": other, "gemId": best }));
    assert!((damage() / bare - 1.0 - gain).abs() < 0.001, "{best}: promised {gain}, got {}", damage() / bare - 1.0);
    let _ = std::fs::remove_dir_all(&host.dir);
}

#[test]
fn the_watchlist_folder_and_the_list_follow_each_other() {
    let Some(host) = boot("folder") else { return };
    let (xml, _) = source(&host);
    let code = call(&host, "save_build_code", json!({}))["code"].clone();
    call(&host, "new_build", json!({ "name": "Mine" }));
    let builds = host.dir.join("Builds");
    let dir = builds.join("Watchlist");
    let scan = || command(&host, "scan", json!({ "builds": builds }));
    let names = |state: &Value| state["refs"].as_array().unwrap().iter().map(|r| r["label"].as_str().unwrap().to_string()).collect::<Vec<_>>();

    assert_eq!(names(&scan()), Vec::<String>::new());
    let state = command(&host, "add", json!({ "code": code, "label": "Guide: maps", "source": "link", "builds": builds }));
    assert!(dir.join("Guide- maps.xml").is_file());
    let id = state["refs"][0]["id"].clone();
    command(&host, "ticks", json!({ "list": [{ "id": id, "on": true, "rank": 4 }] }));

    std::fs::rename(dir.join("Guide- maps.xml"), dir.join("Bleed.xml")).unwrap();
    let state = scan();
    assert_eq!((names(&state), &state["refs"][0]["rank"]), (vec!["Bleed".to_string()], &json!(4)));

    std::fs::write(dir.join("Dropped in.xml"), xml.replace("+50 to maximum Life", "+90 to maximum Life")).unwrap();
    std::fs::write(dir.join("Broken.xml"), "<nonsense/>").unwrap();
    let state = scan();
    assert_eq!(names(&state), ["Bleed", "Dropped in"]);
    assert!(state["problems"][0].as_str().unwrap().starts_with("Broken: "));

    let state = command(&host, "remove", json!({ "id": id }));
    assert_eq!(names(&state), ["Dropped in"]);
    assert!(dir.join("Removed/Bleed.xml").is_file());
    std::fs::remove_file(dir.join("Dropped in.xml")).unwrap();
    assert_eq!(names(&scan()), Vec::<String>::new());
    let _ = std::fs::remove_dir_all(&host.dir);
}

#[test]
fn a_gain_is_the_change_from_taking_the_path() {
    let Some(host) = boot("gain") else { return };
    call(&host, "new_build", json!({ "name": "Mine" }));
    // On automatic level each point also adds a level, which is not the passive's doing.
    call(&host, "set_level", json!({ "level": 50 }));
    let pool = || call(&host, "power_stat_values", json!({ "stats": ["TotalEHP"] }))["values"]["TotalEHP"].as_f64().unwrap();
    // The way there is travel nodes, whose attribute is a choice PoB does not score, so only the last step is measured.
    let id = (1..70000)
        .find(|id| {
            let notable = host.engine("node_info", json!({ "id": id })).is_ok_and(|n| n["type"] == "Notable" && n["ascendancyName"].is_null());
            if !notable || host.engine("alloc_node", json!({ "id": id })).is_err() {
                return false;
            }
            let with = pool();
            call(&host, "dealloc_node", json!({ "id": id }));
            with > pool()
        })
        .expect("a notable that makes the build tougher");
    let base = pool();
    let rows = command(&host, "gain", json!({ "paths": [[id]] }));
    command(&host, "take", json!({ "ids": [id] }));
    let real = pool() / base - 1.0;
    assert!(real > 0.0);
    assert_eq!(rows[0]["id"], id);
    assert!((rows[0]["defence"].as_f64().unwrap() - real).abs() < 1e-6, "{} is not {real}", rows[0]["defence"]);
    let _ = std::fs::remove_dir_all(&host.dir);
}

fn gems(host: &EngineHost) -> Vec<String> {
    let skills = call(host, "get_skills", json!({}));
    let groups = skills["socketGroups"].as_array().cloned().unwrap_or_default();
    groups.iter().flat_map(|g| g["gems"].as_array().cloned().unwrap_or_default()).map(|g| format!("{}:{}", g["nameSpec"].as_str().unwrap_or(""), g["level"])).collect()
}

fn equipped(host: &EngineHost) -> Vec<String> {
    let slots = call(host, "list_slots", json!({}));
    slots["slots"].as_array().unwrap().iter().filter_map(|s| s["itemName"].as_str().map(str::to_string)).collect()
}

#[test]
fn one_undo_walks_back_through_passives_gems_and_gear() {
    let Some(host) = boot("history") else { return };
    source(&host);
    let mut seen = vec![(allocated(&host).len(), gems(&host), equipped(&host))];
    call(&host, "history_mark", json!({}));

    let facts = call(&host, "gem_facts", json!({}));
    let id = facts["gems"]["Rage II"]["gemId"].clone();
    let skill = facts["gems"].as_object().unwrap().values().find(|f| f["kind"] == "skill" && f["level"] == 1).unwrap()["gemId"].clone();
    let group = call(&host, "add_socket_group", json!({}))["groupIndex"].clone();
    call(&host, "add_gem", json!({ "groupIndex": group, "gemId": skill }));
    call(&host, "history_mark", json!({ "label": "skill" }));
    seen.push((allocated(&host).len(), gems(&host), equipped(&host)));
    call(&host, "add_gem", json!({ "groupIndex": group, "gemId": id }));
    call(&host, "history_mark", json!({ "label": "support" }));
    seen.push((allocated(&host).len(), gems(&host), equipped(&host)));
    call(&host, "equip_item_raw", json!({ "text": "Rarity: RARE\nTest Band\nIron Ring\nImplicits: 0\n+50 to maximum Life", "slot": "Ring 1" }));
    call(&host, "history_mark", json!({ "label": "ring" }));
    seen.push((allocated(&host).len(), gems(&host), equipped(&host)));
    call(&host, "reset_tree", json!({}));
    let last = call(&host, "history_mark", json!({ "label": "reset" }));
    seen.push((allocated(&host).len(), gems(&host), equipped(&host)));
    assert_eq!((last["undo"].as_i64(), last["undoLabel"].as_str()), (Some(4), Some("reset")));
    assert!(seen[4].0 < seen[3].0 && seen[3].2 != seen[2].2 && seen[2].1 != seen[1].1 && seen[1].1 != seen[0].1);

    // Back and forth twice, so a step that was already restored once still holds what it held.
    for _ in 0..2 {
        for i in (0..4).rev() {
            let at = call(&host, "history_undo", json!({}));
            assert_eq!(at["undo"], i as i64);
            call(&host, "history_mark", json!({}));
            assert_eq!((allocated(&host).len(), gems(&host), equipped(&host)), seen[i], "undo to {i}");
        }
        assert_eq!(call(&host, "history_undo", json!({}))["undo"], 0);
        for i in 1..5 {
            let at = call(&host, "history_redo", json!({}));
            assert_eq!(at["redo"], 4 - i as i64);
            call(&host, "history_mark", json!({}));
            assert_eq!((allocated(&host).len(), gems(&host), equipped(&host)), seen[i], "redo to {i}");
        }
    }
    call(&host, "history_undo", json!({}));
    call(&host, "history_mark", json!({}));
    call(&host, "set_level", json!({ "level": 33 }));
    assert_eq!(call(&host, "history_mark", json!({ "label": "level" }))["redo"], 0, "a new change drops what was undone");
}

#[test]
fn a_gem_says_which_uncut_gem_makes_it_and_when() {
    let Some(host) = boot("facts") else { return };
    let facts = call(&host, "gem_facts", json!({}));
    let (one, two) = (&facts["gems"]["Rage I"], &facts["gems"]["Rage II"]);
    assert_eq!(one["kind"], "support");
    assert!(two["level"].as_i64() > one["level"].as_i64(), "{one} {two}");
    assert!(two["uncut"].as_str().unwrap().contains("Uncut Support Gem"), "{two}");
    assert!(one["ladder"].as_array().unwrap().len() >= 2);
    let tip = call(&host, "gem_tooltip", json!({ "gemId": two["gemId"] })).to_string();
    assert!(tip.contains("Unlock with") && tip.contains(two["uncut"].as_str().unwrap()), "{tip}");
    assert!(facts["gems"].as_object().unwrap().len() > 400);
}

#[test]
fn plans_and_builds_take_the_names_you_give_them() {
    let Some(host) = boot("names") else { return };
    let (xml, _) = source(&host);
    let builds = host.dir.join("builds");
    let b = builds.to_str().unwrap();
    let state = command(&host, "add", json!({ "builds": b, "xml": xml, "label": "First", "source": "test" }));
    let id = state["refs"][0]["id"].clone();
    let state = command(&host, "rename", json!({ "builds": b, "id": id, "label": "Better name" }));
    assert_eq!(state["refs"][0]["label"], "Better name");
    assert!(builds.join("Watchlist/Better name.xml").is_file());

    let made = command(&host, "new_plan", json!({ "builds": b, "name": "Version 1.0", "from": "open", "owner": "Hero" }));
    assert!(Path::new(made["path"].as_str().unwrap()).ends_with("My plans/Hero/Version 1.0.xml"), "{made}");
    let twice = PLUGIN.command(&host, "new_plan", json!({ "builds": b, "name": "Version 1.0", "from": "reference", "id": id, "owner": "Hero" }));
    assert!(twice.unwrap_err().contains("already a plan"), "a plan is never replaced");
    command(&host, "new_plan", json!({ "builds": b, "name": "Version 2", "from": "reference", "id": id, "owner": "Hero" }));
    let moved = command(&host, "rename_plan", json!({ "builds": b, "path": made["path"], "name": "Boss version" }));
    assert!(Path::new(moved["path"].as_str().unwrap()).is_file() && !Path::new(made["path"].as_str().unwrap()).exists());
    command(&host, "remove_plan", json!({ "builds": b, "path": moved["path"] }));
    let plans = command(&host, "plans", json!({ "builds": b }));
    assert_eq!(plans.as_array().unwrap().len(), 1);
    assert!(builds.join("My plans/Removed").is_dir());
}

#[test]
fn a_project_holds_versions_that_can_move() {
    let Some(host) = boot("projects") else { return };
    source(&host);
    let builds = host.dir.join("builds");
    let b = builds.to_str().unwrap();
    let projects = || command(&host, "projects", json!({ "builds": b, "owner": "Hero" }));
    let rows = || command(&host, "plans", json!({ "builds": b })).as_array().unwrap().iter().map(|p| (p["project"].as_str().map(str::to_string), p["name"].as_str().unwrap().to_string())).collect::<std::collections::BTreeSet<_>>();
    let row = |project: Option<&str>, name: &str| (project.map(str::to_string), name.to_string());

    let bleed = command(&host, "new_project", json!({ "builds": b, "owner": "Hero", "name": "Bleed" }))["name"].clone();
    command(&host, "new_project", json!({ "builds": b, "owner": "Hero", "name": "Eviscerate" }));
    assert_eq!(projects(), json!(["Bleed", "Eviscerate"]));
    assert!(PLUGIN.command(&host, "new_project", json!({ "builds": b, "owner": "Hero", "name": "Bleed" })).is_err());
    let one = command(&host, "new_plan", json!({ "builds": b, "name": "Version 1", "from": "open", "owner": "Hero", "project": bleed }));
    command(&host, "new_plan", json!({ "builds": b, "name": "Version 1", "from": "open", "owner": "Hero", "project": "Eviscerate" }));
    assert!(Path::new(one["path"].as_str().unwrap()).ends_with("My plans/Hero/Bleed/Version 1.xml"));
    assert!(PLUGIN.command(&host, "move_plan", json!({ "builds": b, "owner": "Hero", "path": one["path"], "project": "Eviscerate" })).is_err(), "a build is never replaced");
    let moved = command(&host, "move_plan", json!({ "builds": b, "owner": "Hero", "path": one["path"], "project": "Eviscerate", "name": "Version 2" }));
    assert_eq!(rows(), [row(Some("Eviscerate"), "Version 1"), row(Some("Eviscerate"), "Version 2")].into());
    command(&host, "move_plan", json!({ "builds": b, "owner": "Hero", "path": moved["path"], "project": null }));
    assert!(rows().contains(&row(None, "Version 2")));
    command(&host, "rename_project", json!({ "builds": b, "owner": "Hero", "project": "Eviscerate", "name": "Big hits" }));
    assert_eq!(projects(), json!(["Big hits", "Bleed"]));
    command(&host, "remove_project", json!({ "builds": b, "owner": "Hero", "project": "Big hits" }));
    assert_eq!(rows(), [row(None, "Version 2")].into());
    assert!(builds.join("My plans/Removed").read_dir().unwrap().count() > 0, "removed builds can still be found");
}

#[test]
#[ignore = "measures: set POB_BUILD to a build file"]
fn undo_steps_stay_small() {
    let Some(host) = boot("memory") else { return };
    let xml = std::fs::read_to_string(std::env::var("POB_BUILD").unwrap()).unwrap();
    call(&host, "load_build_xml", json!({ "xml": xml, "name": "Big" }));
    let kb = |host: &EngineHost| call(host, "history_mark", json!({ "measure": true }))["kb"].as_f64().unwrap();
    let from = kb(&host);
    let t = std::time::Instant::now();
    for i in 0..100 { call(&host, "history_mark", json!({ "label": i.to_string() })); }
    eprintln!("100 steps: {} KB, {:?} a step", kb(&host) - from, t.elapsed() / 100);
}

#[test]
fn a_guide_is_read_without_joining_the_watchlist_and_measured_on_its_own_skill() {
    let Some(host) = boot("guide-read") else { return };
    let before = command(&host, "state", json!({}))["refs"].as_array().map(Vec::len);
    let (xml, nodes) = source(&host);
    let open = allocated(&host);
    let got = command(&host, "read", json!({ "xml": xml, "label": "A guide", "source": "x", "stages": [{ "name": "Act 1", "xml": xml }] }));
    assert!(nodes.iter().all(|id| got["nodes"].as_array().unwrap().contains(&json!(id))));
    assert_eq!(got["mainSkill"], "Fireball");
    assert_eq!(got["stages"].as_array().unwrap().len(), 1);
    assert!(got["stages"][0]["items"].is_array());
    assert_eq!(command(&host, "state", json!({}))["refs"].as_array().map(Vec::len), before);
    assert_eq!(allocated(&host), open);
    assert_eq!(call(&host, "compare_list", json!({}))["entries"].as_array().map(Vec::len).unwrap_or(0), 0);
}

#[test]
fn your_builds_face_a_boss_of_their_level_until_you_pick_another() {
    let Some(host) = boot("fight") else { return };
    let plans = host.dir.join("My plans");
    std::fs::create_dir_all(&plans).unwrap();
    call(&host, "new_build", json!({}));
    call(&host, "set_level", json!({ "level": 50 }));
    let xml = call(&host, "save_build_xml", json!({}))["xml"].as_str().unwrap().to_string();
    let (own, other) = (plans.join("Mine.xml"), host.dir.join("Guide.xml"));
    std::fs::write(&own, &xml).unwrap();
    std::fs::write(&other, &xml).unwrap();
    let fights = |path: &Path| {
        call(&host, "load_build_file", json!({ "path": path }));
        let p = call(&host, "panel_damage", json!({}));
        (p["boss"].as_str().unwrap().to_string(), p["level"].as_i64().unwrap())
    };
    assert_eq!(fights(&other), ("Pinnacle".into(), 82), "someone else's build keeps PoB's own enemy");
    assert_eq!(fights(&own), ("Boss".into(), 50));

    // So does a build that was only just started, at whatever level it gets to.
    call(&host, "new_build", json!({ "ownLevel": true }));
    let fresh = call(&host, "panel_damage", json!({}));
    assert_eq!((fresh["boss"].as_str(), fresh["level"].as_i64()), (Some("Boss"), Some(1)));
    assert_eq!(call(&host, "get_build", json!({}))["unsaved"], json!(false), "nothing to save yet");
    call(&host, "set_level", json!({ "level": 30 }));
    assert_eq!(call(&host, "panel_damage", json!({}))["level"], 30);
    fights(&own);

    // PoB does not save this choice, as it equals its default.
    call(&host, "set_enemy", json!({ "boss": "Pinnacle" }));
    let chosen = call(&host, "save_build_xml", json!({}))["xml"].as_str().unwrap().to_string();
    std::fs::write(&own, &chosen).unwrap();
    assert_eq!(fights(&own), ("Pinnacle".into(), 82), "the endgame boss stays picked");
    // And once more, as the choice has to be written again by a build that was only opened.
    let again = call(&host, "save_build_xml", json!({}))["xml"].as_str().unwrap().to_string();
    std::fs::write(&own, &again).unwrap();
    assert_eq!(fights(&own), ("Pinnacle".into(), 82));

    // The game's skill panel does not know which enemy was picked here.
    let panel = |boss: &str| {
        call(&host, "set_enemy", json!({ "boss": boss }));
        call(&host, "panel_damage", json!({}))["damage"].as_f64()
    };
    call(&host, "new_build", json!({}));
    call(&host, "set_level", json!({ "level": 50 }));
    call(&host, "equip_item_raw", json!({ "text": "Rarity: RARE\nTest Bow\nShortbow\nImplicits: 0", "slot": "Weapon 1" }));
    let group = call(&host, "add_socket_group", json!({}))["groupIndex"].clone();
    call(&host, "add_gem", json!({ "groupIndex": group, "nameSpec": "Lightning Arrow" }));
    call(&host, "set_main_skill", json!({ "index": group }));
    let shown = panel("Boss").expect("an attack has damage");
    assert!((panel("Pinnacle").unwrap() - shown).abs() < 0.01);

    // It shows a skill as if it were used without a break, and a minion's damage not at all.
    call(&host, "equip_item_raw", json!({ "text": "Rarity: RARE\nTest Sword\nShortsword\nImplicits: 0", "slot": "Weapon 1" }));
    let shows = |gem: &str| {
        let group = call(&host, "add_socket_group", json!({}))["groupIndex"].clone();
        call(&host, "add_gem", json!({ "groupIndex": group, "nameSpec": gem }));
        call(&host, "set_main_skill", json!({ "index": group }));
        let real = call(&host, "get_overview_stats", json!({ "fields": ["AverageDamage", "Speed", "Cooldown"] }))["stats"].take();
        (call(&host, "panel_damage", json!({}))["damage"].as_f64(), real)
    };
    let (shown, real) = shows("Rending Dash");
    let waits = real["AverageDamage"].as_f64().unwrap() * real["Speed"].as_f64().unwrap();
    assert!(real["Cooldown"].as_f64().unwrap() > 1.0 && shown.unwrap() > waits * 2.0, "{shown:?} {real}");
    assert_eq!(shows("Skeletal Arsonist").0, None);
    assert_eq!(shows("Skeletal Warrior").0, None, "a gem without a skill is not a swing of the sword");
    let _ = std::fs::remove_dir_all(&host.dir);
}
