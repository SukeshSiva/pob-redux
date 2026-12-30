use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Value};

use crate::digest::{Digest, Item, STATS};

#[derive(Default)]
struct Tally {
    builds: BTreeMap<String, Vec<u64>>,
}

impl Tally {
    /// Counts each name once per build.
    fn add(&mut self, build: u64, names: BTreeSet<String>) {
        for name in names {
            self.builds.entry(name).or_default().push(build);
        }
    }

    fn ranked(&self) -> Vec<(&String, &Vec<u64>)> {
        let mut list: Vec<_> = self.builds.iter().collect();
        list.sort_by(|a, b| b.1.len().cmp(&a.1.len()).then(a.0.cmp(b.0)));
        list
    }
}

/// "Ring 2" and "Ring 1" hold the same choice, and so does every jewel socket.
fn slot_kind(slot: &str) -> String {
    if slot.starts_with("Jewel") {
        return "Jewel".into();
    }
    slot.trim_end_matches(|c: char| c.is_ascii_digit() || c == ' ').to_string()
}

/// A unique counts by its name and anything else by its base, since rare names are random.
fn pick(item: &Item) -> (String, bool) {
    let unique = matches!(item.rarity.as_str(), "UNIQUE" | "RELIC");
    let title = item.name.split(", ").next().unwrap_or(&item.name);
    (if unique || item.base.is_empty() { title } else { &item.base }.to_string(), unique)
}

fn gear_of(d: &Digest) -> BTreeSet<(String, String, bool)> {
    d.items
        .iter()
        .map(|i| {
            let (name, unique) = pick(i);
            (slot_kind(&i.slot), name, unique)
        })
        .collect()
}

fn median(sorted: &[f64]) -> f64 {
    let mid = sorted.len() / 2;
    if sorted.len() % 2 == 1 {
        sorted[mid]
    } else {
        (sorted[mid - 1] + sorted[mid]) / 2.0
    }
}

/// `refs` are the counted builds with their ids; `by` in the result lists those ids in the same order.
pub fn blend(refs: &[(u64, &Digest)], mine: &Digest) -> Value {
    // Node ids mean something else on another patch's tree, so such a build counts for everything but passives.
    let same_tree: Vec<&Digest> = refs.iter().map(|(_, r)| *r).filter(|r| r.tree_version == mine.tree_version).collect();
    let mut nodes: BTreeMap<i64, usize> = BTreeMap::new();
    for id in same_tree.iter().flat_map(|r| r.nodes.iter().collect::<BTreeSet<_>>()) {
        *nodes.entry(*id).or_default() += 1;
    }
    let own: BTreeSet<i64> = mine.nodes.iter().copied().collect();
    let nodes: Vec<Value> = nodes.iter().map(|(id, n)| json!({ "id": id, "count": n, "mine": own.contains(id) })).collect();

    let mut skills = Tally::default();
    let mut links: BTreeMap<&str, Tally> = BTreeMap::new();
    for (id, r) in refs {
        skills.add(*id, r.skills.iter().map(|s| s.name.clone()).collect());
        for s in &r.skills {
            links.entry(&s.name).or_default().add(*id, s.links.iter().cloned().collect());
        }
    }
    let skills: Vec<Value> = skills
        .ranked()
        .into_iter()
        .map(|(name, by)| {
            let have = mine.skills.iter().find(|s| s.name == *name);
            let supports: Vec<Value> = links[name.as_str()]
                .ranked()
                .into_iter()
                .map(|(gem, by)| json!({ "name": gem, "count": by.len(), "by": by, "mine": have.is_some_and(|s| s.links.contains(gem)) }))
                .collect();
            json!({ "name": name, "count": by.len(), "by": by, "mine": have.is_some(), "links": supports })
        })
        .collect();

    let mut gear: BTreeMap<(String, String, bool), Vec<u64>> = BTreeMap::new();
    for (id, r) in refs {
        for key in gear_of(r) {
            gear.entry(key).or_default().push(*id);
        }
    }
    let worn = gear_of(mine);
    let mut gear: Vec<_> = gear.into_iter().collect();
    gear.sort_by(|a, b| a.0 .0.cmp(&b.0 .0).then(b.1.len().cmp(&a.1.len())).then(a.0.cmp(&b.0)));
    let gear: Vec<Value> = gear
        .iter()
        .map(|(key, by)| json!({ "slot": key.0, "name": key.1, "unique": key.2, "count": by.len(), "by": by, "mine": worn.contains(key) }))
        .collect();

    let stats: Vec<Value> = STATS
        .iter()
        .filter_map(|stat| {
            let read = |d: &Digest| d.stats.iter().find(|s| s.stat == *stat).map(|s| s.value);
            let mut values: Vec<f64> = refs.iter().filter_map(|(_, r)| read(r)).collect();
            values.sort_by(f64::total_cmp);
            let (low, high) = (*values.first()?, *values.last()?);
            Some(json!({ "stat": stat, "low": low, "median": median(&values), "high": high, "count": values.len(), "mine": read(mine) }))
        })
        .collect();

    json!({ "builds": refs.len(), "treeBuilds": same_tree.len(), "nodes": nodes, "skills": skills, "gear": gear, "stats": stats })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::digest::{Skill, Stat};

    fn build(nodes: &[i64], skill: &str, links: &[&str], items: &[(&str, &str, &str)], life: f64) -> Digest {
        Digest {
            nodes: nodes.to_vec(),
            skills: vec![Skill { name: skill.into(), links: links.iter().map(|s| s.to_string()).collect() }],
            items: items.iter().map(|(s, n, r)| Item { slot: s.to_string(), name: n.to_string(), base: "Iron Ring".into(), rarity: r.to_string(), text: String::new() }).collect(),
            stats: vec![Stat { stat: "Life".into(), value: life }],
            ..Digest::default()
        }
    }

    #[test]
    fn picks_are_counted_once_per_build_and_marked_against_mine() {
        let a = build(&[1, 2, 3], "Gas Arrow", &["Swift", "Multishot"], &[("Ring 1", "Doom Loop, Iron Ring", "RARE"), ("Ring 2", "Fate Band, Iron Ring", "RARE")], 1000.0);
        let b = build(&[1, 2], "Gas Arrow", &["Swift"], &[("Ring 2", "Blackheart, Iron Ring", "UNIQUE")], 3000.0);
        let mine = build(&[1, 9], "Gas Arrow", &["Multishot"], &[("Ring 1", "Blackheart, Iron Ring", "UNIQUE")], 500.0);
        let out = blend(&[(7, &a), (3, &b)], &mine);

        assert_eq!(out["nodes"], json!([{ "id": 1, "count": 2, "mine": true }, { "id": 2, "count": 2, "mine": false }, { "id": 3, "count": 1, "mine": false }]));
        assert_eq!(out["skills"][0]["links"], json!([{ "name": "Swift", "count": 2, "by": [7, 3], "mine": false }, { "name": "Multishot", "count": 1, "by": [7], "mine": true }]));
        assert_eq!(
            out["gear"],
            json!([{ "slot": "Ring", "name": "Blackheart", "unique": true, "count": 1, "by": [3], "mine": true }, { "slot": "Ring", "name": "Iron Ring", "unique": false, "count": 1, "by": [7], "mine": false }])
        );
        assert_eq!(out["treeBuilds"], 2);
        let old = Digest { tree_version: "0_4".into(), ..a.clone() };
        let mixed = blend(&[(7, &old), (3, &b)], &mine);
        assert_eq!((&mixed["builds"], &mixed["treeBuilds"]), (&json!(2), &json!(1)));
        assert_eq!(mixed["nodes"].as_array().unwrap().len(), 2);
        assert_eq!(out["stats"], json!([{ "stat": "Life", "low": 1000.0, "median": 2000.0, "high": 3000.0, "count": 2, "mine": 500.0 }]));
    }

    #[test]
    fn no_references_blend_to_nothing() {
        let out = blend(&[], &Digest::default());
        assert_eq!(out, json!({ "builds": 0, "treeBuilds": 0, "nodes": [], "skills": [], "gear": [], "stats": [] }));
    }
}
