//! Updates this fork's Windows zip in place. The new version is downloaded, checked and unpacked first; the swap
//! happens on the restart button, and the version it replaces stays in `previous` so it can be put back.

use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};

const RELEASE: &str = "https://api.github.com/repos/SukeshSiva/pob-redux/releases/latest";
const EXE: &str = "pob-redux.exe";
const NEXT: &str = "update";
const PREVIOUS: &str = "previous";
const VERSION: &str = "version.txt";
/// What a release zip holds, and so all that a swap may touch.
const PARTS: [&str; 4] = [EXE, "pob", "pob1", "LICENSE"];

fn text(e: impl std::fmt::Display) -> String {
    e.to_string()
}

/// The unpacked zip this copy runs from; an installed or a development copy has none.
fn home() -> Option<PathBuf> {
    if !cfg!(windows) || cfg!(debug_assertions) {
        return None;
    }
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    (exe.file_name()? == EXE && complete(dir) && !dir.join("uninstall.exe").exists()).then(|| dir.to_path_buf())
}

pub fn possible() -> bool {
    home().is_some()
}

fn complete(dir: &Path) -> bool {
    [EXE, "pob", "pob1"].iter().all(|p| dir.join(p).exists())
}

async fn release() -> Result<serde_json::Value, String> {
    let reply = crate::fetch_client()?.get(RELEASE).send().await.and_then(|r| r.error_for_status()).map_err(text)?;
    serde_json::from_slice(&reply.bytes().await.map_err(text)?).map_err(text)
}

fn version_of(release: &serde_json::Value) -> Result<&str, String> {
    release["tag_name"].as_str().and_then(|t| t.strip_prefix("exilodus-")).ok_or_else(|| "the newest release has no version".into())
}

/// The version of this fork's newest release, from its tag `exilodus-1.2.3`.
#[tauri::command]
pub async fn latest_release() -> Result<String, String> {
    version_of(&release().await?).map(str::to_owned)
}

/// The zip's address, size and SHA-256, as GitHub lists them.
fn zip_of(release: &serde_json::Value) -> Result<(&str, u64, &str), String> {
    let asset = release["assets"].as_array().into_iter().flatten().find(|a| a["name"].as_str().is_some_and(|n| n.ends_with("-windows.zip"))).ok_or("this release has no Windows zip")?;
    let sum = asset["digest"].as_str().and_then(|d| d.strip_prefix("sha256:")).ok_or("this release has no checksum, so it was not downloaded")?;
    Ok((asset["browser_download_url"].as_str().ok_or("this release has no address")?, asset["size"].as_u64().unwrap_or(0), sum))
}

/// Downloads and unpacks the newest release next to the app. Nothing of the running version changes yet.
#[tauri::command]
pub async fn update_download(app: AppHandle) -> Result<String, String> {
    let dir = home().ok_or("this copy cannot update itself")?;
    let release = release().await?;
    let version = version_of(&release)?.to_string();
    let (url, size, sum) = zip_of(&release)?;
    let next = dir.join(NEXT);
    if next.exists() {
        std::fs::remove_dir_all(&next).map_err(text)?;
    }
    std::fs::create_dir_all(&next).map_err(|e| format!("{} cannot be written to: {e}", dir.display()))?;
    let done = fetch(&app, url, size, sum, &next).await.and_then(|()| std::fs::write(next.join(VERSION), &version).map_err(text));
    if let Err(e) = done {
        let _ = std::fs::remove_dir_all(&next);
        return Err(e);
    }
    Ok(version)
}

async fn fetch(app: &AppHandle, url: &str, size: u64, sum: &str, next: &Path) -> Result<(), String> {
    // The shared client gives up after twenty seconds, too short for a hundred megabytes.
    let mut reply = crate::fetch_client()?.get(url).timeout(std::time::Duration::from_secs(1800)).send().await.and_then(|r| r.error_for_status()).map_err(text)?;
    let zip = next.join("release.zip");
    let mut out = std::fs::File::create(&zip).map_err(text)?;
    let (mut hash, mut got, mut told) = (Sha256::new(), 0u64, 0u64);
    while let Some(chunk) = reply.chunk().await.map_err(text)? {
        std::io::Write::write_all(&mut out, &chunk).map_err(text)?;
        hash.update(&chunk);
        got += chunk.len() as u64;
        let share = got * 100 / size.max(1);
        if share != told {
            told = share;
            let _ = app.emit("update-progress", share.min(100));
        }
    }
    drop(out);
    let actual: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if !actual.eq_ignore_ascii_case(sum) {
        return Err("the download does not match its checksum, so it was thrown away".into());
    }
    let to = next.to_path_buf();
    tauri::async_runtime::spawn_blocking(move || unpack(&zip, &to)).await.map_err(text)?
}

/// Unpacks with the tar that comes with Windows, and lifts the parts out of the zip's own folder.
fn unpack(zip: &Path, next: &Path) -> Result<(), String> {
    let raw = next.join("raw");
    std::fs::create_dir_all(&raw).map_err(text)?;
    let tar = PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into())).join("System32").join("tar.exe");
    let mut run = std::process::Command::new(tar);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut run, 0x0800_0000); // no console window
    let done = run.arg("-xf").arg(zip).arg("-C").arg(&raw).output().map_err(text)?;
    if !done.status.success() {
        return Err(format!("the download could not be unpacked: {}", String::from_utf8_lossy(&done.stderr).trim()));
    }
    let inner = std::iter::once(raw.clone()).chain(std::fs::read_dir(&raw).map_err(text)?.flatten().map(|e| e.path())).find(|d| complete(d)).ok_or("the download is not a whole PoB Exilodus")?;
    for part in PARTS.iter().filter(|p| inner.join(p).exists()) {
        std::fs::rename(inner.join(part), next.join(part)).map_err(text)?;
    }
    std::fs::remove_dir_all(&raw).map_err(text)?;
    std::fs::remove_file(zip).map_err(text)
}

/// Moves the parts in `from` into `dir`, and what they replace into `out`. If any move fails, all of them are taken back.
fn swap(dir: &Path, from: &Path, out: &Path) -> Result<(), String> {
    if !complete(from) {
        return Err("that version is not complete".into());
    }
    std::fs::create_dir_all(out).map_err(text)?;
    let mut moved: Vec<(PathBuf, PathBuf)> = Vec::new();
    let steps = PARTS.iter().filter(|p| from.join(p).exists()).flat_map(|p| [(dir.join(p), out.join(p)), (from.join(p), dir.join(p))]);
    for (a, b) in steps {
        if !a.exists() {
            continue;
        }
        if let Err(e) = std::fs::rename(&a, &b) {
            for (a, b) in moved.iter().rev() {
                let _ = std::fs::rename(b, a);
            }
            return Err(format!("{} is in use, so nothing was changed: {e}", a.display()));
        }
        moved.push((a, b));
    }
    Ok(())
}

/// Puts the version in `from` in place, keeping the running one in `previous`.
fn change(dir: &Path, from: &str, running: &str) -> Result<(), String> {
    let (source, out, previous) = (dir.join(from), dir.join("outgoing"), dir.join(PREVIOUS));
    if out.exists() {
        std::fs::remove_dir_all(&out).map_err(text)?;
    }
    swap(dir, &source, &out)?;
    // The new version is in place, so a leftover that cannot be tidied up must not read as a failed update.
    let tidy = || -> std::io::Result<()> {
        std::fs::write(out.join(VERSION), running)?;
        std::fs::remove_dir_all(&source)?;
        if previous.exists() {
            std::fs::remove_dir_all(&previous)?;
        }
        std::fs::rename(&out, &previous)
    };
    if let Err(e) = tidy() {
        eprintln!("[update] the old version was not kept: {e}");
    }
    Ok(())
}

/// The version that can be put back, if there is one.
#[tauri::command]
pub fn update_previous() -> Option<String> {
    let dir = home()?.join(PREVIOUS);
    complete(&dir).then(|| std::fs::read_to_string(dir.join(VERSION)).ok())?
}

/// Swaps in the downloaded version, or with `undo` the one before, and starts it.
#[tauri::command]
pub async fn update_apply(app: AppHandle, undo: bool) -> Result<(), String> {
    let dir = home().ok_or("this copy cannot update itself")?;
    let running = app.package_info().version.to_string();
    tauri::async_runtime::spawn_blocking(move || change(&dir, if undo { PREVIOUS } else { NEXT }, &running)).await.map_err(text)??;
    app.restart()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn version(dir: &Path, name: &str) {
        std::fs::create_dir_all(dir.join("pob")).unwrap();
        std::fs::create_dir_all(dir.join("pob1")).unwrap();
        std::fs::write(dir.join(EXE), name).unwrap();
        std::fs::write(dir.join("pob").join("data"), name).unwrap();
    }
    fn reads(dir: &Path) -> (String, String) {
        (std::fs::read_to_string(dir.join(EXE)).unwrap(), std::fs::read_to_string(dir.join("pob").join("data")).unwrap())
    }
    fn at(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("exilodus-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn an_update_can_be_undone_and_done_again() {
        let dir = at("swap");
        version(&dir, "old");
        std::fs::write(dir.join("mine.txt"), "kept").unwrap();
        version(&dir.join(NEXT), "new");
        change(&dir, NEXT, "1.0.0").unwrap();
        assert_eq!(reads(&dir), ("new".into(), "new".into()));
        assert_eq!(reads(&dir.join(PREVIOUS)), ("old".into(), "old".into()));
        assert_eq!(std::fs::read_to_string(dir.join(PREVIOUS).join(VERSION)).unwrap(), "1.0.0");
        assert!(!dir.join(NEXT).exists());
        change(&dir, PREVIOUS, "1.1.0").unwrap();
        assert_eq!(reads(&dir), ("old".into(), "old".into()));
        assert_eq!(std::fs::read_to_string(dir.join(PREVIOUS).join(VERSION)).unwrap(), "1.1.0");
        change(&dir, PREVIOUS, "1.0.0").unwrap();
        assert_eq!(reads(&dir), ("new".into(), "new".into()));
        assert_eq!(std::fs::read_to_string(dir.join("mine.txt")).unwrap(), "kept");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn half_a_version_is_never_swapped_in() {
        let dir = at("half");
        version(&dir, "old");
        std::fs::create_dir_all(dir.join(NEXT)).unwrap();
        std::fs::write(dir.join(NEXT).join(EXE), "new").unwrap();
        assert!(change(&dir, NEXT, "1.0.0").is_err());
        assert_eq!(reads(&dir), ("old".into(), "old".into()));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn a_file_in_use_puts_everything_back() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = at("busy");
        version(&dir, "old");
        version(&dir.join(NEXT), "new");
        let held = std::fs::OpenOptions::new().read(true).share_mode(1).open(dir.join("pob1").join("..").join("pob").join("data")).unwrap();
        assert!(change(&dir, NEXT, "1.0.0").is_err());
        drop(held);
        assert_eq!(reads(&dir), ("old".into(), "old".into()));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_release_without_a_checksum_is_refused() {
        let asset = |digest: serde_json::Value| serde_json::json!({ "tag_name": "exilodus-1.2.0", "assets": [{ "name": "PoB-Exilodus-1.2.0-windows.zip", "size": 5, "digest": digest, "browser_download_url": "https://x" }] });
        assert_eq!(zip_of(&asset("sha256:ab".into())), Ok(("https://x", 5, "ab")));
        assert!(zip_of(&asset(serde_json::Value::Null)).is_err());
        assert_eq!(version_of(&asset("sha256:ab".into())), Ok("1.2.0"));
    }
}
