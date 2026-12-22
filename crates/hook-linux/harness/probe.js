function (facts) {
  window.__probe = {
    runs: ((window.__probe && window.__probe.runs) || 0) + 1,
    readyState: document.readyState,
    origin: location.origin,
    tauriReady: !!window.__TAURI_INTERNALS__,
    messagePort: !!window.webkit.messageHandlers.ipc,
    facts,
  }
}
