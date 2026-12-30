use std::collections::BTreeMap;

use pobredux_plugin_api::Host;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Digest {
    pub class_name: Option<String>,
    pub ascendancy: Option<String>,
    pub level: u64,
    pub main_skill: Option<String>,
    pub tree_version: String,
    pub nodes: Vec<i64>,
    pub skills: Vec<Skill>,
    pub items: Vec<Item>,
    pub stats: Vec<Stat>,
}

impl Digest {
    /// Leaves the stats out: a number read back from JSON can differ in its last digit.
    pub fn same_build(&self, other: &Digest) -> bool {
        self.level == other.level && self.ascendancy == other.ascendancy && self.nodes == other.nodes && self.skills == other.skills && self.items.len() == other.items.len() && self.items.iter().zip(&other.items).all(|(a, b)| a.slot == b.slot && a.name == b.name && a.base == b.base)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Skill {
    pub name: String,
    pub links: Vec<Gem>,
}

pub type Gem = String;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Item {
    pub slot: String,
    pub name: String,
    #[serde(default)]
    pub base: String,
    pub rarity: String,
    /// The item as PoB writes it, to measure it on the open build.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub text: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Stat {
    pub stat: String,
    pub value: f64,
}

/// Sidebar stats worth averaging; the rest are per-skill detail that differs by setup.
pub const STATS: &[&str] = &[
    "FullDPS", "CombinedDPS", "TotalEHP", "Life", "EnergyShield", "Mana", "Spirit", "Armour", "Evasion", "FireResist", "ColdResist", "LightningResist",
    "ChaosResist", "Speed", "CritChance", "EffectiveMovementSpeedMod",
];

/// PoB leaves Combined DPS out of the list when it equals one of these, so the highest one listed is that number.
const COMBINED: &[&str] = &["CombinedDPS", "WithPoisonDPS", "WithIgniteDPS", "WithBleedDPS", "WithDotDPS", "TotalDPS"];

fn string(v: &Value) -> Option<String> {
    v.as_str().filter(|s| !s.is_empty()).map(str::to_string)
}

fn node_ids(v: &Value) -> Vec<i64> {
    v.as_array().into_iter().flatten().filter_map(Value::as_i64).collect()
}

/// The first gem of a group is the skill and the others support it. A group with a source comes with an item, so nobody picked it.
fn skills<'a>(groups: impl Iterator<Item = &'a Value>, name: impl Fn(&Value) -> Option<String>) -> Vec<Skill> {
    let mut out: Vec<Skill> = Vec::new();
    for group in groups.filter(|g| g["enabled"] != false && g["source"].is_null()) {
        let mut gems = group["gems"].as_array().into_iter().flatten().filter(|g| g["enabled"] != false).filter_map(&name);
        let Some(first) = gems.next() else { continue };
        let at = out.iter().position(|s| s.name == first).unwrap_or_else(|| {
            out.push(Skill { name: first, links: Vec::new() });
            out.len() - 1
        });
        for gem in gems {
            if !out[at].links.contains(&gem) {
                out[at].links.push(gem);
            }
        }
    }
    out
}

fn rarity_in(text: &str) -> Option<String> {
    text.lines().find_map(|l| l.strip_prefix("Rarity: ")).map(|r| r.trim().to_string())
}

/// Digests the build `params` names. PoB's comparison list is borrowed for it and put back as it was.
pub fn reference(host: &dyn Host, params: Value) -> Result<Digest, String> {
    read(host, params, None)
}

/// Digests a watched build with its damage measured on the skill it is built around, whichever one its file points at, so the numbers of two builds mean the same.
/// `about` is what is known of it in words, such as its title and address.
pub fn measured(host: &dyn Host, params: Value, about: &str) -> Result<Digest, String> {
    read(host, params, Some(about))
}

fn read(host: &dyn Host, params: Value, about: Option<&str>) -> Result<Digest, String> {
    let before = host.engine("compare_list", json!({}))?;
    let open = host.engine("get_tree_state", json!({}))?;
    let added = host.engine("compare_add", params)?;
    let index = added["active"].clone();
    let result = about.map_or(Ok(()), |a| pick_main(host, &a.to_lowercase().replace('-', " "))).and_then(|()| read_entry(host, &added, &open));
    host.engine("compare_remove", json!({ "index": index }))?;
    if before["active"].as_u64().unwrap_or(0) > 0 {
        host.engine("compare_select", json!({ "index": before["active"] }))?;
    }
    result
}

fn damage(summary: &Value) -> Option<f64> {
    let listed = |key: &str| summary["rows"].as_array().into_iter().flatten().filter(|r| r["stat"] == key).find_map(|r| r["theirs"].as_f64());
    COMBINED.iter().filter_map(|k| listed(k)).max_by(f64::total_cmp)
}

/// Authors give the skill a build is about the most supports, and often name it in the title. The first such skill that deals damage is the one to measure.
fn pick_main(host: &dyn Host, about: &str) -> Result<(), String> {
    let facts = host.engine("gem_facts", json!({}))?;
    let groups = host.engine("compare_skills", json!({}))?;
    let mut found: Vec<(usize, Value)> = Vec::new();
    for row in groups["rows"].as_array().into_iter().flatten() {
        let group = &row["theirs"];
        if !group.is_object() || group["enabled"] == false || !group["source"].is_null() {
            continue;
        }
        let gems: Vec<String> = group["gems"].as_array().into_iter().flatten().filter(|g| g["enabled"] != false).filter_map(|g| string(&g["name"])).collect();
        let Some(skill) = gems.iter().find(|g| facts["gems"][g.as_str()]["kind"] == "skill") else { continue };
        let named = if about.contains(&skill.to_lowercase()) { 10 } else { 0 };
        found.push((gems.len() + named, row["index"].clone()));
    }
    // A stable sort, so the author's own order settles a draw.
    found.sort_by_key(|(score, _)| std::cmp::Reverse(*score));
    for (_, index) in &found {
        host.engine("compare_set_loadout", json!({ "socketGroup": index }))?;
        if damage(&host.engine("compare_summary", json!({}))?).is_some_and(|d| d > 0.0) {
            return Ok(());
        }
    }
    if let Some((_, first)) = found.first() {
        host.engine("compare_set_loadout", json!({ "socketGroup": first }))?;
    }
    Ok(())
}

fn read_entry(host: &dyn Host, added: &Value, open: &Value) -> Result<Digest, String> {
    let meta = added["entries"].as_array().and_then(|e| e.last()).cloned().unwrap_or_default();
    let tree = host.engine("compare_tree", json!({}))?;
    if host.engine("get_tree_state", json!({}))?["allocatedNodes"] != open["allocatedNodes"] {
        return Err("the open tree changed while the build was being read; add it again".into());
    }
    let lost = node_ids(&tree["lost"]);
    let mut nodes: Vec<i64> = node_ids(&open["allocatedNodes"]).into_iter().filter(|id| !lost.contains(id)).collect();
    nodes.extend(node_ids(&tree["gained"]));
    nodes.sort_unstable();
    nodes.dedup();

    let groups = host.engine("compare_skills", json!({}))?;
    let summary = host.engine("compare_summary", json!({}))?;
    let shown = host.engine("compare_items", json!({}))?;
    // compare_items skips slots the open build does not show, such as its unallocated jewel sockets.
    let report = host.engine("compare_report", json!({ "sections": ["items"] }))?;

    let mut items: BTreeMap<String, Item> = BTreeMap::new();
    for row in shown["rows"].as_array().into_iter().flatten() {
        if let (Some(slot), Some(name)) = (string(&row["slot"]), string(&row["theirs"]["name"])) {
            let theirs = &row["theirs"];
            items.insert(slot.clone(), Item { slot, name, base: string(&theirs["base"]).unwrap_or_default(), rarity: string(&theirs["rarity"]).unwrap_or_default(), text: String::new() });
        }
    }
    for row in report["items"].as_array().into_iter().flatten() {
        if let (Some(slot), Some(name)) = (string(&row["slot"]), string(&row["theirs"])) {
            let rarity = row["theirsText"].as_str().and_then(rarity_in).unwrap_or_default();
            items.entry(slot.clone()).or_insert(Item { slot, name, base: string(&row["theirsBase"]).unwrap_or_default(), rarity, text: String::new() });
        }
    }
    for item in items.values_mut() {
        if let Ok(found) = host.engine("compare_item_text", json!({ "slot": item.slot, "side": "theirs" })) {
            item.text = string(&found["text"]).unwrap_or_default();
        }
    }

    let mut stats: Vec<Stat> = Vec::new();
    if let Some(value) = damage(&summary) {
        stats.push(Stat { stat: "CombinedDPS".into(), value });
    }
    for row in summary["rows"].as_array().into_iter().flatten() {
        if let (Some(stat), Some(value)) = (string(&row["stat"]), row["theirs"].as_f64()) {
            if STATS.contains(&stat.as_str()) && !stats.iter().any(|s| s.stat == stat) {
                stats.push(Stat { stat, value });
            }
        }
    }

    Ok(Digest {
        class_name: string(&meta["className"]),
        ascendancy: string(&meta["ascendClassName"]),
        level: meta["level"].as_u64().unwrap_or(1),
        main_skill: string(&report["theirs"]["mainSkill"]),
        tree_version: string(&meta["treeVersion"]).unwrap_or_default(),
        nodes,
        skills: skills(groups["rows"].as_array().into_iter().flatten().map(|r| &r["theirs"]).filter(|g| g.is_object()), |g| string(&g["name"])),
        items: items.into_values().collect(),
        stats,
    })
}

pub fn open_build(host: &dyn Host) -> Result<Digest, String> {
    let build = host.engine("get_build", json!({}))?;
    let tree = host.engine("get_tree_state", json!({}))?;
    let groups = host.engine("get_skills", json!({}))?;
    let items = host.engine("get_items", json!({}))?;
    let output = host.engine("get_stats", json!({ "fields": STATS }))?;
    let main = groups["socketGroups"].as_array().into_iter().flatten().find(|g| g["isMainSkill"] == true);
    let gem = |g: &Value| string(&g["nameSpec"]).or_else(|| string(&g["name"]));
    Ok(Digest {
        class_name: string(&build["className"]),
        ascendancy: string(&build["ascendClassName"]).filter(|a| a != "None"),
        level: build["level"].as_u64().unwrap_or(1),
        main_skill: main.and_then(|g| gem(&g["gems"][0])),
        tree_version: string(&tree["treeVersion"]).unwrap_or_default(),
        nodes: node_ids(&tree["allocatedNodes"]),
        skills: skills(groups["socketGroups"].as_array().into_iter().flatten(), gem),
        items: items["items"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|i| Some(Item { slot: string(&i["equippedSlot"])?, name: string(&i["name"])?, base: string(&i["baseName"]).unwrap_or_default(), rarity: string(&i["rarity"]).unwrap_or_default(), text: string(&i["raw"]).unwrap_or_default() }))
            .collect(),
        stats: STATS.iter().filter_map(|s| Some(Stat { stat: s.to_string(), value: output["stats"][s].as_f64()? })).collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_build_is_the_same_whatever_its_numbers() {
        let one = Digest { level: 50, nodes: vec![1, 2], stats: vec![Stat { stat: "Life".into(), value: 0.1 + 0.2 }], ..Digest::default() };
        let read = Digest { stats: vec![Stat { stat: "Life".into(), value: 0.3 }], ..one.clone() };
        assert!(one != read && one.same_build(&read));
        assert!(!one.same_build(&Digest { nodes: vec![1], ..one.clone() }));
    }
}
