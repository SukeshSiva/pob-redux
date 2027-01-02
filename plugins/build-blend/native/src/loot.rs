//! The items ticked on the Items tab, made to stand out in the filter the user already plays with. Only ever adds: the
//! rules go on top, and every line of the filter under them stays as it was.

use std::path::{Path, PathBuf};

use pobredux_plugin_api::{Game, Host};
use serde_json::{json, Value};

const START: &str = "# >>> PoB Exilodus: items you picked";
const STOP: &str = "# <<< PoB Exilodus";
const BASED: &str = "# On top of: ";
pub const FILE: &str = "PoB Exilodus.filter";

fn config(game: Game) -> &'static str {
    match game {
        Game::Poe1 => "production_Config.ini",
        Game::Poe2 => "poe2_production_Config.ini",
    }
}

/// The game's own folder, known by its settings file. Nothing is written anywhere else.
fn game_folder(host: &dyn Host, args: &Value) -> Result<PathBuf, String> {
    let list = args.get("folders").and_then(Value::as_array).ok_or("folders is required")?;
    list.iter()
        .filter_map(Value::as_str)
        .map(PathBuf::from)
        .find(|f| f.is_absolute() && f.join(config(host.game())).is_file())
        .ok_or_else(|| "The game's folder was not found. Start the game once, then try again.".into())
}

/// What `item_filter=` in the settings names: a file beside them, or one followed online. None when no filter is on.
fn chosen(folder: &Path, settings: &str) -> Option<PathBuf> {
    let name = settings.lines().find_map(|l| l.trim().strip_prefix("item_filter="))?.trim();
    let path = |name: &str| {
        // A plain name only, so nothing outside the folder is ever read.
        let plain = !name.is_empty() && !name.contains(['/', '\\']) && name != "..";
        let places = [folder.join(name), folder.join(format!("{name}.filter")), folder.join("OnlineFilters").join(name)];
        plain.then(|| places.into_iter().find(|p| p.is_file())).flatten()
    };
    let now = path(name)?;
    if now.file_name().is_some_and(|f| f == FILE) {
        let own = std::fs::read_to_string(&now).ok()?;
        // Ours already: start again from the filter it was made from, so that one's updates come along.
        return own.lines().find_map(|l| l.strip_prefix(BASED)).and_then(path).or(Some(now));
    }
    Some(now)
}

/// A filter without the part we put on top.
fn without_ours(text: &str) -> String {
    match (text.find(START), text.find(STOP)) {
        (Some(a), Some(b)) if a < b => {
            let rest = text[b..].split_once('\n').map_or("", |(_, r)| r);
            format!("{}{}", &text[..a], rest.trim_start_matches(['\r', '\n']))
        }
        _ => text.to_string(),
    }
}

/// "NeverSink-2semistr-PoE2" for a filter followed online, whose file is only an id; the file's name otherwise.
fn title(path: &Path, text: &str) -> String {
    text.lines()
        .take(12)
        .find_map(|l| l.strip_prefix("#name:"))
        .map(|n| n.trim().to_string())
        .unwrap_or_else(|| path.file_stem().unwrap_or_default().to_string_lossy().into_owned())
}

fn rules(uniques: &[String], bases: &[String]) -> String {
    let show = |what: &str, rarity: &str, list: &[String], colour: &str, effect: &str| {
        if list.is_empty() {
            return String::new();
        }
        let names = list.iter().map(|b| format!("\"{b}\"")).collect::<Vec<_>>().join(" ");
        format!(
            "Show # {what}\n\tRarity {rarity}\n\tBaseType == {names}\n\tSetFontSize 45\n\tSetTextColor 255 255 255 255\n\tSetBorderColor {colour} 255\n\tSetBackgroundColor {colour} 210\n\tPlayAlertSound 3 300\n\tPlayEffect {effect}\n\tMinimapIcon 0 {effect} Star\n\n"
        )
    };
    format!(
        "{}{}",
        show("uniques you picked", "Unique", uniques, "190 60 190", "Pink"),
        show("bases you picked", "Normal Magic Rare", bases, "20 130 170", "Cyan")
    )
}

fn names(args: &Value, key: &str) -> Result<Vec<String>, String> {
    let list = args.get(key).and_then(Value::as_array).ok_or_else(|| format!("{key} is required"))?;
    let mut out = Vec::new();
    for v in list {
        let name = v.as_str().ok_or_else(|| format!("{key} must be names"))?;
        if name.is_empty() || name.contains(['"', '\n', '\r']) {
            return Err(format!("{name:?} is not the name of an item"));
        }
        out.push(name.to_string());
    }
    out.sort();
    out.dedup();
    Ok(out)
}

struct Base {
    path: Option<PathBuf>,
    name: Option<String>,
    text: String,
}

fn base(folder: &Path, game: Game) -> Result<Base, String> {
    let settings = std::fs::read(folder.join(config(game))).map_err(|e| e.to_string())?;
    let Some(path) = chosen(folder, &String::from_utf8_lossy(&settings)) else {
        return Ok(Base { path: None, name: None, text: String::new() });
    };
    let text = without_ours(&String::from_utf8_lossy(&std::fs::read(&path).map_err(|e| e.to_string())?));
    let name = (path.file_name().is_none_or(|f| f != FILE)).then(|| title(&path, &text));
    Ok(Base { path: Some(path), name, text })
}

/// Which filter the picks would go on top of, and whether the game has ours on.
pub fn look(host: &dyn Host, args: &Value) -> Result<Value, String> {
    let folder = game_folder(host, args)?;
    let settings = std::fs::read(folder.join(config(host.game()))).map_err(|e| e.to_string())?;
    let on = String::from_utf8_lossy(&settings).lines().any(|l| l.trim().strip_prefix("item_filter=").is_some_and(|n| n.trim().trim_end_matches(".filter") == FILE.trim_end_matches(".filter")));
    Ok(json!({ "base": base(&folder, host.game())?.name, "on": on, "saved": folder.join(FILE).is_file() }))
}

pub fn save(host: &dyn Host, args: &Value) -> Result<Value, String> {
    let (uniques, bases) = (names(args, "uniques")?, names(args, "bases")?);
    let folder = game_folder(host, args)?;
    let base = base(&folder, host.game())?;
    let under = base.path.as_deref().and_then(Path::file_name).filter(|f| *f != FILE).map(|f| format!("{BASED}{}\n", f.to_string_lossy())).unwrap_or_default();
    let text = format!("{START}\n{under}{}{STOP}\n\n{}", rules(&uniques, &bases), base.text);
    let path = folder.join(FILE);
    if path.is_symlink() {
        return Err(format!("{FILE} is a link to another file, so it was left alone"));
    }
    host.write_atomic(&path, text.as_bytes())?;
    Ok(json!({ "path": path.to_string_lossy(), "base": base.name }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("exilodus-loot-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("OnlineFilters")).unwrap();
        dir
    }

    #[test]
    fn the_filter_under_the_picks_stays_as_it_was() {
        let under = "#name:Mine\nHide\n\tClass == \"Rings\"\n";
        let ours = format!("{START}\n{BASED}abc\n{}{STOP}\n\n{under}", rules(&["Utility Belt".into()], &[]));
        assert_eq!(without_ours(&ours), under);
        assert_eq!(without_ours(under), under);
        assert!(ours.contains("BaseType == \"Utility Belt\"") && !rules(&["A".into()], &["B".into()]).contains("Hide"));
    }

    #[test]
    fn finds_the_filter_the_game_uses() {
        let dir = folder("find");
        std::fs::write(dir.join("OnlineFilters/ER1"), "#Online Item Filter\n#name:NeverSink\nShow\n").unwrap();
        std::fs::write(dir.join(config(Game::Poe2)), "a=1\nitem_filter=ER1\nitem_filter_loaded_successfully=ER1\n").unwrap();
        let b = base(&dir, Game::Poe2).unwrap();
        assert_eq!(b.name.as_deref(), Some("NeverSink"));
        // Ours is on: what it was made from is read again, not our own copy.
        std::fs::write(dir.join(FILE), format!("{START}\n{BASED}ER1\n{STOP}\n\nold\n")).unwrap();
        std::fs::write(dir.join(config(Game::Poe2)), format!("item_filter={FILE}\n")).unwrap();
        assert!(base(&dir, Game::Poe2).unwrap().text.contains("NeverSink"));
        std::fs::remove_file(dir.join("OnlineFilters/ER1")).unwrap();
        assert_eq!(base(&dir, Game::Poe2).unwrap().text, "old\n");
        std::fs::write(dir.join(config(Game::Poe2)), "item_filter=../secret\n").unwrap();
        assert!(base(&dir, Game::Poe2).unwrap().path.is_none());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_name_cannot_break_out_of_its_rule() {
        assert!(names(&json!({ "bases": ["A\" \nHide"] }), "bases").is_err());
        assert_eq!(names(&json!({ "bases": ["B", "A", "B"] }), "bases").unwrap(), ["A", "B"]);
    }
}
