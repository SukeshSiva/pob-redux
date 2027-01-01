use tauri::{Manager, WebviewWindow};

/// While another window, mostly the game, is in front, the page lets go of caches and memory it can rebuild. It goes on running.
pub fn rest(window: &tauri::Window, on: bool) {
    #[cfg(windows)]
    if let Some(page) = window.get_webview_window(window.label()) {
        let _ = page.with_webview(move |webview| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL};
            use windows_core::Interface;
            let level = if on { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
            if let Ok(core) = webview.controller().CoreWebView2().and_then(|c| c.cast::<ICoreWebView2_19>()) {
                let _ = core.SetMemoryUsageTargetLevel(level);
            }
        });
    }
    #[cfg(not(windows))]
    let _ = (window, on);
}

// Tauri 2.13 adds browser_accelerator_keys(false); until we can move to it, set WebView2's flag directly.
pub fn disable_browser_keys(window: &WebviewWindow) {
    #[cfg(all(windows, not(debug_assertions)))]
    let _ = window.with_webview(|webview| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings3;
        use windows_core::Interface;
        let settings = webview
            .controller()
            .CoreWebView2()
            .and_then(|core| core.Settings())
            .and_then(|s| s.cast::<ICoreWebView2Settings3>());
        if let Ok(settings) = settings {
            let _ = settings.SetAreBrowserAcceleratorKeysEnabled(false);
        }
    });
    #[cfg(any(not(windows), debug_assertions))]
    let _ = window;
}
