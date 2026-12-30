//! The user's bookmarked websites, shown inside the main window in a browser pane of their own.
//!
//! A site is a stranger: it gets its own cookies and storage, no command of this app answers it, it cannot
//! navigate to the app's own pages, open windows or save files.

use serde::Serialize;
use tauri::webview::{DownloadEvent, NewWindowResponse, PageLoadEvent, WebviewBuilder};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Rect, Url, Webview, WebviewUrl};

pub const LABEL: &str = "site";

#[derive(Clone, Serialize)]
struct Page {
    url: String,
    loading: bool,
}

#[derive(serde::Deserialize, Clone, Copy)]
pub struct Area {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

impl Area {
    fn rect(self) -> Rect {
        Rect { position: LogicalPosition::new(self.x, self.y).into(), size: LogicalSize::new(self.w.max(1.0), self.h.max(1.0)).into() }
    }
}

/// The open web only: never the app's own origins, this computer or a local file.
fn allowed(url: &Url) -> bool {
    let Some(host) = url.host_str() else { return url.as_str() == "about:blank" };
    let host = host.trim_end_matches('.').to_ascii_lowercase();
    matches!(url.scheme(), "https" | "http") && host.contains('.') && !host.ends_with("localhost") && host.parse::<std::net::Ipv4Addr>().is_err()
}

fn parse(url: &str) -> Result<Url, String> {
    let url = Url::parse(url).map_err(|e| format!("not a link: {e}"))?;
    if allowed(&url) && url.scheme() != "about" {
        Ok(url)
    } else {
        Err("only links to websites can be opened here".into())
    }
}

fn pane(app: &AppHandle) -> Result<Webview, String> {
    app.get_webview(LABEL).ok_or_else(|| "no site is open".into())
}

/// Shows `url`, or the page the pane was left on when there is none. Async, because making a webview in a plain command locks up on Windows.
#[tauri::command]
pub async fn site_show(app: AppHandle, url: Option<String>, area: Area) -> Result<(), String> {
    let url = url.map(|u| parse(&u)).transpose()?;
    if let Some(open) = app.get_webview(LABEL) {
        open.set_bounds(area.rect()).map_err(|e| e.to_string())?;
        if let Some(url) = url {
            open.navigate(url).map_err(|e| e.to_string())?;
        }
        return open.show().map_err(|e| e.to_string());
    }
    let url = url.ok_or("no site is open")?;
    let window = app.get_window("main").ok_or("the main window is gone")?;
    let data = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("sites");
    let popups = app.clone();
    let builder = WebviewBuilder::new(LABEL, WebviewUrl::External(url))
        .data_directory(data)
        .on_navigation(allowed)
        .on_new_window(move |url, _| {
            if allowed(&url) {
                if let Some(open) = popups.get_webview(LABEL) {
                    let _ = open.navigate(url);
                }
            }
            NewWindowResponse::Deny
        })
        .on_download(|webview, event| {
            if let DownloadEvent::Requested { .. } = event {
                let _ = webview.app_handle().emit_to("main", "site:download", ());
            }
            false
        })
        .on_page_load(|webview, page| {
            let _ = webview.app_handle().emit_to("main", "site:page", Page { url: page.url().to_string(), loading: page.event() == PageLoadEvent::Started });
        });
    let rect = area.rect();
    window.add_child(builder, rect.position, rect.size).map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn site_area(app: AppHandle, area: Area) -> Result<(), String> {
    pane(&app)?.set_bounds(area.rect()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn site_hide(app: AppHandle) -> Result<(), String> {
    app.get_webview(LABEL).map_or(Ok(()), |w| w.hide().map_err(|e| e.to_string()))
}

/// Ends the pane and gives its memory back.
#[tauri::command]
pub fn site_close(app: AppHandle) -> Result<(), String> {
    app.get_webview(LABEL).map_or(Ok(()), |w| w.close().map_err(|e| e.to_string()))
}

#[tauri::command]
pub fn site_go(app: AppHandle, to: String) -> Result<(), String> {
    let pane = pane(&app)?;
    match to.as_str() {
        "back" => pane.eval("history.back()"),
        "forward" => pane.eval("history.forward()"),
        "reload" => pane.reload(),
        _ => return Err(format!("no way to go {to}")),
    }
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn site_url(app: AppHandle) -> Result<String, String> {
    pane(&app)?.url().map(|u| u.to_string()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_open_web_is_shown() {
        for ok in ["https://poe.ninja/poe2/builds", "http://example.com"] {
            assert!(parse(ok).is_ok(), "{ok}");
        }
        for bad in ["http://tauri.localhost/", "http://localhost:1420", "http://127.0.0.1:8080", "http://[::1]/", "file:///C:/x", "javascript:alert(1)", "tauri://localhost", "http://router/", "about:blank"] {
            assert!(parse(bad).is_err(), "{bad}");
        }
    }
}
