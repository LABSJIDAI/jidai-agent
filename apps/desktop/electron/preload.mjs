import { contextBridge, ipcRenderer, webFrame, webUtils } from "electron";
import { installBrowserShortcutFocusTracking } from "./browser-shortcut-focus.mjs";
import { DESKTOP_STREAM_FETCH_CHANNEL } from "./stream-http-fetch.mjs";

// Also called for the frames in the window, such as a preview. They get nothing of this.
if (process.isMainFrame) {
  const NATIVE_MENU_OPEN_SETTINGS_EVENT = "jidai:native-menu:open-settings";
  const NATIVE_MENU_TOGGLE_SIDEBAR_EVENT = "jidai:native-menu:toggle-sidebar";
  const NATIVE_MENU_CHECK_UPDATES_EVENT = "jidai:native-menu:check-updates";
  const NATIVE_MENU_ZOOM_EVENT = "jidai:native-menu:zoom";
  const BROWSER_BOUNDS_INVALIDATED_EVENT = "jidai:browser:bounds-invalidated";

  let lastBrowserGeometry = null;
  let windowFullscreen = ipcRenderer.sendSync("jidai:window-fullscreen-sync") === true;
  let windowInView = ipcRenderer.sendSync("jidai:window-in-view-sync") !== false;
  const windowInViewListeners = new Set();

  async function sendBrowserGeometry(channel, bounds, ...args) {
    // Capture zoom in the same renderer turn as the CSS measurement, not after IPC.
    const geometry = { ...bounds, zoomFactor: webFrame.getZoomFactor() };
    if (channel === "jidai:browser:bounds" && lastBrowserGeometry
      && ["x", "y", "width", "height", "zoomFactor"].every((key) => geometry[key] === lastBrowserGeometry[key])) {
      return true;
    }
    lastBrowserGeometry = geometry;
    try {
      const accepted = await ipcRenderer.invoke(channel, geometry, ...args);
      if (accepted === false && lastBrowserGeometry === geometry) lastBrowserGeometry = null;
      return accepted;
    } catch (error) {
      if (lastBrowserGeometry === geometry) lastBrowserGeometry = null;
      throw error;
    }
  }

  function normalizePlatform(value) {
    if (value === "darwin" || value === "linux") return value;
    if (value === "win32") return "windows";
    return "linux";
  }

  function applyShellDocumentMarkers() {
    try {
      const root = document?.documentElement;
      if (!root) return false;

      root.dataset.jidaiShell = "electron";
      root.dataset.windowFullscreen = String(windowFullscreen);
      root.classList.add("jidai-electron");
      if (process.platform === "darwin") {
        root.classList.add("jidai-platform-mac");
      } else if (process.platform === "win32") {
        root.classList.add("jidai-platform-windows");
      } else if (process.platform === "linux") {
        root.classList.add("jidai-platform-linux");
      }
      return true;
    } catch {
      return false;
    }
  }

  function notifyMenuOverlayDismiss() {
    ipcRenderer.send("jidai:menu-overlay:dismiss");
  }

  function installMenuOverlayDismissListeners() {
    try {
      const target = window;
      target.addEventListener("pointerdown", notifyMenuOverlayDismiss, { capture: true });
      target.addEventListener("wheel", notifyMenuOverlayDismiss, { capture: true, passive: true });
      target.addEventListener("keydown", notifyMenuOverlayDismiss, { capture: true });
      return true;
    } catch {
      return false;
    }
  }

  function linkOpenPreferences() {
    // Read at activation so Settings changes and reloads use the same saved
    // preference as the renderer, without a second main-process preference store.
    try {
      const prefs = JSON.parse(window.localStorage.getItem("jidai.preferences"));
      return { external: prefs?.linkOpenDestination === "external", ask: prefs?.askBeforeOpeningLinks !== false };
    } catch {
      return { external: false, ask: true };
    }
  }

  function openLink(url, sessionId) {
    ipcRenderer.send("jidai:browser:linkClick", { url, sessionId, ...linkOpenPreferences() });
  }

  if (process.isMainFrame) {
    installBrowserShortcutFocusTracking(window, (tabId) => {
      ipcRenderer.send("jidai:browser:shortcut-focus", tabId);
    });
    window.addEventListener("click", (event) => {
      if (!event.isTrusted || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.composedPath().find((node) => node instanceof HTMLAnchorElement);
      if (!anchor || anchor.isContentEditable || anchor.hasAttribute("download")) return;
      if (!/^(https?:)?\/\//i.test(anchor.getAttribute("href") ?? "")) return;
      let url;
      try { url = new URL(anchor.href); } catch { return; }
      if (!["http:", "https:"].includes(url.protocol)) return;
      if (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      openLink(url.href, anchor.closest("[data-session-surface-id]")?.getAttribute("data-session-surface-id") ?? null);
    }, { capture: true });
  }

  // Selected text and ordinary editors use Chromium's native context-menu event.
  // Explicit editor action menus compose their own editing + formatting menu.
  window.addEventListener("contextmenu", (event) => {
    const eventPath = event.composedPath();
    const composedEditor = eventPath.some((node) => node instanceof HTMLElement && node.hasAttribute("data-native-context-menu-editable"));
    const editable = eventPath.some((node) => node instanceof HTMLElement && (
      node.isContentEditable || node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement
    ));
    const selection = window.getSelection();
    const selectedTarget = event.target instanceof Node && selection?.toString() && selection.containsNode(event.target, true);
    if (!composedEditor && (editable || selectedTarget)) {
      event.stopImmediatePropagation();
      return;
    }
    if (composedEditor) return;
    // Preserve Chromium's image hit-test and pixel clipboard operation, including
    // linked images. Do not let surrounding message/link menus swallow it.
    if (eventPath.some((node) => node instanceof HTMLImageElement)) {
      event.stopImmediatePropagation();
      return;
    }
    const anchor = event.composedPath().find((node) => node instanceof HTMLAnchorElement);
    if (!anchor || anchor.isContentEditable || anchor.hasAttribute("download")) return;
    const href = anchor.getAttribute("href") ?? "";
    if (!/^(https?:)?\/\//i.test(href)) return;
    let url;
    try { url = new URL(anchor.href); } catch { return; }
    if (!["http:", "https:"].includes(url.protocol)) return;
    if (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    ipcRenderer.send("jidai:browser:linkContextMenu", {
      url: url.href,
      point: { x: event.clientX, y: event.clientY },
      sessionId: anchor.closest("[data-session-surface-id]")?.getAttribute("data-session-surface-id") ?? null,
    });
  }, { capture: true });

  let desktopDistribution = null;
  try {
    desktopDistribution = ipcRenderer.sendSync("jidai:desktop-distribution-sync");
  } catch {
    desktopDistribution = null;
  }

  let durableAnalyticsEnabled = false;

  function openDesktopFetchStream(url, init, notify) {
    const { port1, port2 } = new MessageChannel();
    let closed = false;
    const cancel = () => {
      if (closed) return;
      closed = true;
      port1.close();
    };
    const disconnected = () => {
      if (closed) return;
      cancel();
      notify({ type: "error", message: "Desktop stream disconnected." });
    };
    port1.onmessage = ({ data }) => {
      if (closed) return;
      if (data.type === "error" || data.type === "end" || (data.type === "headers" && !data.hasBody)) cancel();
      notify(data);
    };
    port1.onmessageerror = disconnected;
    port1.addEventListener("close", disconnected);
    try {
      ipcRenderer.postMessage(DESKTOP_STREAM_FETCH_CHANNEL, [url, init], [port2]);
    } catch (error) {
      cancel();
      port2.close();
      throw error;
    }
    return { pull: () => { if (!closed) port1.postMessage("pull"); }, cancel };
  }

  contextBridge.exposeInMainWorld("__JIDAI_ELECTRON__", {
    ...(process.isMainFrame ? { openFetchStream: openDesktopFetchStream } : {}),
    invokeDesktop(command, ...args) {
      return ipcRenderer.invoke("jidai:desktop", command, ...args);
    },
    analytics: {
      launchId: ipcRenderer.sendSync("jidai:analytics:launch-id"),
      configure(config) {
        durableAnalyticsEnabled = ipcRenderer.sendSync("jidai:analytics:configure", config) === true;
      },
      enqueue(event, properties) {
        return durableAnalyticsEnabled
          ? ipcRenderer.invoke("jidai:analytics:enqueue", event, properties) : false;
      },
      flush() { if (durableAnalyticsEnabled) ipcRenderer.send("jidai:analytics:flush"); },
    },
    windowInView: {
      get() { return windowInView; },
      onChange(callback) {
        windowInViewListeners.add(callback);
        return () => windowInViewListeners.delete(callback);
      },
    },
    sessionPins: {
      read() { return ipcRenderer.sendSync("jidai:session-pins:read"); },
      update(change) { return ipcRenderer.sendSync("jidai:session-pins:update", change); },
    },
    computer: {
      // The agent needs computer use the chat does not have yet; null when answered.
      onRequest(callback) {
        const handler = (_event, payload) => callback(payload);
        ipcRenderer.on("jidai:computer:request", handler);
        return () => ipcRenderer.removeListener("jidai:computer:request", handler);
      },
      onPrivateValues(callback) {
        const handler = (_event, payload) => callback(payload);
        ipcRenderer.on("jidai:computer:private-values", handler);
        return () => ipcRenderer.removeListener("jidai:computer:private-values", handler);
      },
    },
    dictation: {
      onEvent(callback) {
        const handler = (_event, payload) => callback(payload);
        ipcRenderer.on("jidai:dictation:event", handler);
        return () => ipcRenderer.removeListener("jidai:dictation:event", handler);
      },
    },
    fileSystem: {
      getPathForFile(file) {
        return webUtils.getPathForFile(file);
      },
    },
    shell: {
      openExternal(url) {
        return ipcRenderer.invoke("jidai:shell:openExternal", url);
      },
      relaunch() {
        return ipcRenderer.invoke("jidai:shell:relaunch");
      },
    },
    system: {
      getArchitectureInfo() {
        return ipcRenderer.invoke("jidai:system:architecture");
      },
    },
    migration: {
      readSnapshot() {
        return ipcRenderer.invoke("jidai:migration:read");
      },
      ackSnapshot() {
        return ipcRenderer.invoke("jidai:migration:ack");
      },
    },
    brandIcon: {
      apply(url) {
        return ipcRenderer.invoke("jidai:desktop", "__applyBrandIcon", url ?? null);
      },
      getState() {
        return ipcRenderer.invoke("jidai:desktop", "__getBrandIconState");
      },
    },
    dev: {
      evalRelaunch() {
        return ipcRenderer.invoke("jidai:desktop", "__evalRelaunch");
      },
    },
    updater: {
      getChannel() {
        return ipcRenderer.invoke("jidai:updater:getChannel");
      },
      setChannel(channel) {
        return ipcRenderer.invoke("jidai:updater:setChannel", channel);
      },
      check(channel, targetVersion, options) {
        return ipcRenderer.invoke("jidai:updater:check", channel, targetVersion, options);
      },
      download() {
        return ipcRenderer.invoke("jidai:updater:download");
      },
      discardStaged(version) {
        return ipcRenderer.invoke("jidai:updater:discardStaged", version);
      },
      installAndRestart() {
        return ipcRenderer.invoke("jidai:updater:installAndRestart");
      },
      /** Subscribe to incremental download progress from electron-updater. */
      onDownloadProgress(callback) {
        const handler = (_event, data) => callback(data);
        ipcRenderer.on("jidai:updater:download-progress", handler);
        return () => {
          ipcRenderer.removeListener("jidai:updater:download-progress", handler);
        };
      },
    },
    recovery: {
      recordHealthy() {
        ipcRenderer.send("jidai:analytics:ready");
        return ipcRenderer.invoke("jidai:recovery:recordHealthy");
      },
      list(policy) {
        return ipcRenderer.invoke("jidai:recovery:list", policy);
      },
      restorePrevious() {
        return ipcRenderer.invoke("jidai:recovery:restorePrevious");
      },
      use(id) {
        return ipcRenderer.invoke("jidai:recovery:use", id);
      },
    },
    browser: {
      openLink,
      chooseLinkDestination(id, destination) { return ipcRenderer.invoke("jidai:browser:chooseLinkDestination", id, destination); },
      onLinkOpenRequest(callback) {
        const handler = (_event, request) => callback(request);
        ipcRenderer.on("jidai:browser:link-open-request", handler);
        return () => ipcRenderer.removeListener("jidai:browser:link-open-request", handler);
      },
      show(bounds, sessionId, target) { return sendBrowserGeometry("jidai:browser:show", bounds, sessionId, target); },
      hide(options) {
        lastBrowserGeometry = null;
        return ipcRenderer.invoke("jidai:browser:hide", options);
      },
      openUrl(url, provider, options) { return ipcRenderer.invoke("jidai:browser:openUrl", url, provider, options); },
      setVisibleSession(sessionId) { return ipcRenderer.invoke("jidai:browser:setVisibleSession", sessionId); },
      setPresentation(sessionId, mode) { return ipcRenderer.invoke("jidai:browser:presentation", { sessionId, mode }); },
      focusWindow() { return ipcRenderer.invoke("jidai:browser:focusWindow"); },
      claimDraftTabs(sessionId) { return ipcRenderer.invoke("jidai:browser:claimDraftTabs", sessionId); },
      navigate(url) { return ipcRenderer.invoke("jidai:browser:navigate", url); },
      back() { return ipcRenderer.invoke("jidai:browser:back"); },
      forward() { return ipcRenderer.invoke("jidai:browser:forward"); },
      reload() { return ipcRenderer.invoke("jidai:browser:reload"); },
      setBounds(bounds, target) { return sendBrowserGeometry("jidai:browser:bounds", bounds, target); },
      getState() { return ipcRenderer.invoke("jidai:browser:state"); },
      createTab(url, sessionId) { return ipcRenderer.invoke("jidai:browser:createTab", url, sessionId); },
      closeTab(tabId) { return ipcRenderer.invoke("jidai:browser:closeTab", tabId); },
      suspendTab(tabId) { return ipcRenderer.invoke("jidai:browser:suspendTab", tabId); },
      restoreTab(tabId, sessionId) { return ipcRenderer.invoke("jidai:browser:restoreTab", tabId, sessionId); },
      releaseTab(tabId, sessionId) { return ipcRenderer.invoke("jidai:browser:releaseTab", tabId, sessionId); },
      closeSessionTabs(sessionId) { return ipcRenderer.invoke("jidai:browser:closeSessionTabs", sessionId); },
      selectTab(tabId) { return ipcRenderer.invoke("jidai:browser:selectTab", tabId); },
      reorderTabs(tabIds) { return ipcRenderer.invoke("jidai:browser:reorderTabs", tabIds); },
      setProxy(proxy) { return ipcRenderer.invoke("jidai:browser:setProxy", proxy); },
      setControlEnabled(enabled) { return ipcRenderer.invoke("jidai:browser:setControlEnabled", enabled); },
      setTabPageSize(tabId, key) { return ipcRenderer.invoke("jidai:browser:setTabPageSize", tabId, key); },
      startAgentTurn(sessionId) { return ipcRenderer.invoke("jidai:browser:startAgentTurn", sessionId); },
      endAgentTurn(sessionId) { return ipcRenderer.invoke("jidai:browser:endAgentTurn", sessionId); },
      setAgentPermissionRules(rules) { return ipcRenderer.invoke("jidai:browser:setAgentPermissionRules", rules); },
      showTabContextMenu(tabId, point) { return ipcRenderer.invoke("jidai:browser:tabContextMenu", tabId, point); },
      destroy() {
        lastBrowserGeometry = null;
        return ipcRenderer.invoke("jidai:browser:destroy");
      },
      onStateChange(callback) {
        const handler = (_event, state) => callback(state);
        ipcRenderer.on("jidai:browser:state", handler);
        return () => ipcRenderer.removeListener("jidai:browser:state", handler);
      },
      onPanelOpened(callback) {
        const handler = (_event, payload) => callback(payload);
        ipcRenderer.on("jidai:browser:panel-opened", handler);
        return () => ipcRenderer.removeListener("jidai:browser:panel-opened", handler);
      },
      onPanelClosed(callback) {
        const handler = (_event, payload) => callback(payload);
        ipcRenderer.on("jidai:browser:panel-closed", handler);
        return () => ipcRenderer.removeListener("jidai:browser:panel-closed", handler);
      },
      onPresentationExit(callback) {
        const handler = (_event, payload) => callback(payload);
        ipcRenderer.on("jidai:browser:presentation-exit", handler);
        return () => ipcRenderer.removeListener("jidai:browser:presentation-exit", handler);
      },
    },
    // Development-only observation of native popup menus; main registers no handler otherwise.
    ...(process.env.JIDAI_DEV_MODE === "1" ? {
      contextMenu: {
        inspect() { return ipcRenderer.invoke("jidai:context-menu:inspect"); },
        choose(id) { return ipcRenderer.invoke("jidai:context-menu:choose", id); },
        dismiss() { return ipcRenderer.invoke("jidai:context-menu:dismiss"); },
      },
    } : {}),
    terminal: {
      create(options) { return ipcRenderer.invoke("jidai:terminal:create", options); },
      write(terminalId, data) { return ipcRenderer.invoke("jidai:terminal:write", terminalId, data); },
      resize(terminalId, cols, rows) { return ipcRenderer.invoke("jidai:terminal:resize", terminalId, cols, rows); },
      kill(terminalId) { return ipcRenderer.invoke("jidai:terminal:kill", terminalId); },
      onData(callback) {
        const handler = (_event, payload) => callback(payload);
        ipcRenderer.on("jidai:terminal:data", handler);
        return () => ipcRenderer.removeListener("jidai:terminal:data", handler);
      },
      onExit(callback) {
        const handler = (_event, payload) => callback(payload);
        ipcRenderer.on("jidai:terminal:exit", handler);
        return () => ipcRenderer.removeListener("jidai:terminal:exit", handler);
      },
    },
    meta: {
      distribution: desktopDistribution,
      platform: normalizePlatform(process.platform),
      arch: process.arch,
      osVersion: typeof process.getSystemVersion === "function" ? process.getSystemVersion() : null,
      isPackaged: ipcRenderer.sendSync("jidai:app-packaged-sync") === true,
      version: process.versions.electron,
      evalFatalBootstrapFailure: process.env.JIDAI_EVAL_FATAL_DESKTOP_BOOTSTRAP_FAILURE ?? null,
    },
  });

  if (
    process.env.JIDAI_EVAL_FATAL_DESKTOP_BOOTSTRAP_FAILURE
    && (process.env.JIDAI_EVAL_RECOVERY_CANDIDATES || process.env.JIDAI_EVAL_RECOVERY_RELEASES)
  ) {
    contextBridge.exposeInMainWorld("__jidaiRecoveryControl", {
      snapshot() {
        return ipcRenderer.invoke("jidai:recovery:evalSnapshot");
      },
      select(id) {
        return ipcRenderer.invoke("jidai:recovery:use", id);
      },
    });
  }


  ipcRenderer.on(NATIVE_MENU_OPEN_SETTINGS_EVENT, () => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event(NATIVE_MENU_OPEN_SETTINGS_EVENT));
  });

  ipcRenderer.on(NATIVE_MENU_TOGGLE_SIDEBAR_EVENT, () => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event(NATIVE_MENU_TOGGLE_SIDEBAR_EVENT));
  });

  ipcRenderer.on(NATIVE_MENU_CHECK_UPDATES_EVENT, () => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event(NATIVE_MENU_CHECK_UPDATES_EVENT));
  });

  ipcRenderer.on(NATIVE_MENU_ZOOM_EVENT, (_event, action) => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent(NATIVE_MENU_ZOOM_EVENT, { detail: action }));
  });

  ipcRenderer.on(BROWSER_BOUNDS_INVALIDATED_EVENT, () => {
    lastBrowserGeometry = null;
    window.dispatchEvent(new Event(BROWSER_BOUNDS_INVALIDATED_EVENT));
  });

  ipcRenderer.on("jidai:window-in-view", (_event, inView) => {
    windowInView = inView !== false;
    for (const listener of windowInViewListeners) listener(windowInView);
  });

  ipcRenderer.on("jidai:window-fullscreen", (_event, fullscreen) => {
    windowFullscreen = fullscreen === true;
    applyShellDocumentMarkers();
  });

  if (!applyShellDocumentMarkers() && typeof document !== "undefined") {
    document.addEventListener("DOMContentLoaded", applyShellDocumentMarkers, { once: true });
  }

  if (!installMenuOverlayDismissListeners() && typeof document !== "undefined") {
    document.addEventListener("DOMContentLoaded", installMenuOverlayDismissListeners, { once: true });
  }
}
