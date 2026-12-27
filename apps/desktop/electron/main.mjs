import { processBlankSlateProfile, resolveBlankSlateLaunch } from "./blank-slate-profile.mjs";
import { execFile, execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createDesktopAnalytics, postAnalyticsBatch } from "./desktop-analytics.mjs";
import { createServer } from "node:http";
import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import {
  cp,
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ENGINE_FOLDERS, globalEngineConfigDir, workspaceEngineConfigCandidates } from "@jidai/paths";

import { configureFakeMediaForTests, installMediaPermissionHandlers } from "./media-permissions.mjs";
import { installClientCertificateHandler } from "./client-certificates.mjs";
import { registerMigrationIpc } from "./migration.mjs";
import { createSystemProxyRelay, systemProxyRelayEnv } from "./system-proxy-relay.mjs";
import { pickRemoteDebugPort, remoteDebugMenuItems, remoteDebugRelaunchArgs, resolveRemoteDebugPort } from "./remote-debug-port.mjs";
import { registerSessionPins } from "./session-pins.mjs";
import { createRuntimeManager, createSystemCaCertificateVerifyProc, enrichedPath, resolveJidaiServerConfigPath, sandboxFeatureDenOrigin } from "./runtime.mjs";
import { MANAGED_UPDATES_MESSAGE } from "./managed-updates.mjs";
import { createUpdatePolicyReader, readDesktopUpdateMode, UPDATE_POLICY_PENDING_MESSAGE } from "./update-policy.mjs";
import { createUpdateGraceStore, UPDATE_GRACE_FILENAME } from "./update-grace.mjs";
import { resolveCompatibleArchitectureDownloadUrl } from "./os-version-gate.mjs";
import { registerUpdaterIpc, resolveAppVersion } from "./updater.mjs";
import { createUiControlServer } from "./ui-control-server.mjs";
import { createPrivateTextFilter } from "./private-text-filter.mjs";
import { createApplicationMenu } from "./app-menu.mjs";
import { createNativeContextMenus } from "./context-menu.mjs";
import { createNativeDictation, createSpeechDictation } from "./native-dictation.mjs";
import { applyBrandAppName } from "./brand-app-name.mjs";
import { createBrowserPanel } from "./browser-panel.mjs";
import { deferBrowserStop } from "@jidai/computer-use/browser-navigation";
import { BrowserSecretError, createBrowserSecrets } from "@jidai/computer-use/browser-secrets";
import { createComputerControl } from "@jidai/computer-use/computer-control";
import { runValueCommand } from "@jidai/computer-use/value-command";
import { createPrivateValueUse } from "@jidai/computer-use/private-value-use";
import { createComputerAgentPermissions } from "./computer-agent-permissions.mjs";
import { createBrowserUploadGrantStore, createBrowserUploadPermissions } from "./browser-upload-permissions.mjs";
import { createPrivateValues, createPrivateValueSwitchStore, privateValueEventReport, privateValueReport } from "./private-values.mjs";
import { createPrivateValueStandingStore } from "./private-value-standing.mjs";
import { installComputerHelper } from "./computer-helper-install.mjs";
import { createLocalComputerAdapter } from "./computer-local.mjs";
import { createComputerScripting } from "./computer-scripting.mjs";
import { remoteComputerAdapters } from "./computer-targets.mjs";
import { createWindowsComputerAdapter } from "./computer-windows.mjs";
import { resetPermissionEntry, resolvePermissionEntry } from "./computer-permission-entry.mjs";
import { createWorkspaceStore } from "./workspace-store.mjs";
import {
  buildNukeManifest,
  executeNukeFreshStart,
  runPendingNukeCleanup,
} from "./nuke.mjs";
import { applyDesktopBootstrapBrandIcon } from "./bootstrap-brand-icon.mjs";
import { openExternalUrl } from "./open-external.mjs";
import { createOwnPage, listenToOwnPageOnly } from "./own-page.mjs";
import { chatOutputFolder, listChatOutputFiles, openChatWorkspaceFile, opensFromChatOutput, readChatOutputImage, resolveChatFilePath, resolveWorkspaceFileLaunch, runsWhenOpened } from "./workspace-file-access.mjs";
import { createOpenWithApplications, installedApplicationCommand } from "./open-with-applications.mjs";
import { discoverOpenWithApplications } from "./open-with-discovery.mjs";
import { createMacAppIconResolver } from "./open-with-app-icons.mjs";
const openWithApplications = createOpenWithApplications();
const resolveMacAppIcons = createMacAppIconResolver();
import { resolveAppIdentifier, resolveUserDataPath } from "./dev-profile.mjs";
import { fetchAgentContextDiagnosticsResponse } from "./agent-context-diagnostics-fetch.mjs";
import { fetchFiniteDesktopHttp } from "./finite-http-fetch.mjs";
import { createDesktopStreamFetch, DESKTOP_STREAM_FETCH_CHANNEL } from "./stream-http-fetch.mjs";
import { createDesktopTransferRegistry } from "./binary-transfer.mjs";
import {
  createLinuxDesktopIntegration,
} from "./linux-desktop-integration.mjs";
import { PUBLIC_DESKTOP_DISTRIBUTION } from "./desktop-distribution.mjs";
import {
  applyWindowsTaskbarIcon,
  windowsBrandAppUserModelId,
  windowsBrandShortcutDetails,
  windowsBrandShortcutFileName,
  windowsInstalledShortcutFileName,
  windowsInstalledExecutablePath,
  windowsIconFromNativeImage,
} from "./brand-icon-windows.mjs";
import { createWindowsShortcutScheduler, readWindowsShortcutMarker } from "./windows-shortcut.mjs";
import { resetMacDockIcon } from "./brand-icon-darwin.mjs";
import { createDesktopVaultKeyProvider } from "./secure-vault-key.mjs";
import { installStdioErrorHandlers } from "./stdio-errors.mjs";
import {
  createRendererCrashRecovery,
  installSocketTypeOfServiceGuard,
  runDetachedTask,
} from "./process-resilience.mjs";
import { createQuitSequencer } from "./quit-sequence.mjs";
import { createKeepAwake } from "./keep-awake.mjs";
import {
  attachComputerPopoutWindow,
  attachFloatingViewWindow,
  BROWSER_POPOUT_NAME,
  COMPUTER_POPOUT_NAME,
  computerPopoutWindowOptions,
  floatingViewWindowOptions,
} from "./floating-view-window.mjs";
import { englishOf, ofThisMac } from "./clock.mjs";
import { createStartupLog, startupPhase, withStartupPhase } from "./startup-log.mjs";
import { createWindowStateStore } from "./window-state.mjs";
import { trackWindowInView } from "./window-in-view.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, "../../..");
const require = createRequire(import.meta.url);
// Electron 35 eagerly resolves every export in a named ESM import, including
// safeStorage. Loading through CommonJS keeps safeStorage lazy so isolated demo
// profiles do not show macOS's native keychain dialog before our switches run.
const {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  net: electronNet,
  powerMonitor,
  powerSaveBlocker,
  Notification: ElectronNotification,
  screen,
  session,
  shell,
  systemPreferences,
} = require("electron");
const startNativeDictation = createNativeDictation({
  platform: process.platform, menu: Menu, processId: process.pid, systemRoot: process.env.SystemRoot,
});
const speechDictation = createSpeechDictation({
  platform: process.platform,
  helperPath: path.join(app.isPackaged ? path.join(process.resourcesPath, "helpers") : path.resolve(__dirname, "..", "resources", "helpers"),
    process.platform === "win32" ? "jidai-dictation.exe" : "jidai-dictation"),
  infoPlist: path.resolve(path.dirname(process.execPath), "..", "Info.plist"),
  exists: existsSync,
  readText: (file) => readFileSync(file, "utf8"),
});
const pty = require(["node", "pty"].join("-"));
const isDevMode = process.env.JIDAI_DEV_MODE === "1";
// While it is worked on the page comes from a server on this computer. A packed app only ever shows its own.
const PAGE_SERVED_FROM = app.isPackaged ? "" : process.env.JIDAI_ELECTRON_START_URL?.trim() || process.env.ELECTRON_START_URL?.trim() || "";
const PAGE_FILE = app.isPackaged ? path.join(process.resourcesPath, "app-dist", "index.html") : path.resolve(__dirname, "../../app/dist/index.html");
const isOwnPage = createOwnPage(PAGE_SERVED_FROM || pathToFileURL(PAGE_FILE).href);
listenToOwnPageOnly(ipcMain, isOwnPage);
const DESKTOP_DISTRIBUTION = PUBLIC_DESKTOP_DISTRIBUTION;
const TAURI_APP_IDENTIFIER = DESKTOP_DISTRIBUTION.appIdentifier;
const DEV_APP_IDENTIFIER = `${DESKTOP_DISTRIBUTION.appIdentifier}.dev`;
const DEFAULT_APP_NAME =
  (!app.isPackaged ? process.env.JIDAI_ELECTRON_APP_NAME?.trim() : "") ||
  (isDevMode ? `${DESKTOP_DISTRIBUTION.appName} - Dev` : DESKTOP_DISTRIBUTION.appName);
const BLANK_SLATE_LAUNCH = resolveBlankSlateLaunch({
  appName: DEFAULT_APP_NAME,
  profile: processBlankSlateProfile,
});
const APP_NAME = BLANK_SLATE_LAUNCH.appName;
let currentDisplayAppName = APP_NAME;
installStdioErrorHandlers();
installSocketTypeOfServiceGuard();
// Decline silent platform client-certificate selection on background
// net.fetch / net.request calls (Electron 44+ emits with webContents === null)
// before any network request can start; leave BrowserWindow /
// WebContentsView behavior unchanged.
installClientCertificateHandler(app);
const BASE_APP_IDENTIFIER = isDevMode ? DEV_APP_IDENTIFIER : TAURI_APP_IDENTIFIER;
const APP_IDENTIFIER = resolveAppIdentifier({
  appIdentifierOverride: process.env.JIDAI_ELECTRON_APP_IDENTIFIER,
  appRootPath: APP_ROOT,
  baseAppIdentifier: BASE_APP_IDENTIFIER,
  devAppIdentifier: DEV_APP_IDENTIFIER,
  devProfile: process.env.JIDAI_DEV_PROFILE,
  isDevMode,
  isPackaged: app.isPackaged,
});
if (BLANK_SLATE_LAUNCH.enabled || process.env.JIDAI_ELECTRON_USE_MOCK_KEYCHAIN === "1") {
  // Fresh, isolated development profiles otherwise trigger macOS's native
  // "Login" keychain prompt as soon as Chromium persists an authenticated
  // cookie. That modal blocks the entire Electron main loop and makes the demo
  // appear frozen. Production never sets this flag and continues to use the
  // system keychain normally.
  app.commandLine.appendSwitch("use-mock-keychain");
}
// A page can have a name looked up without fetching anything, and a name can carry something along. It only ever saved a moment.
app.commandLine.appendSwitch("blink-settings", "dnsPrefetchingEnabled=false");
app.commandLine.appendSwitch("lang", englishOf(process.platform === "darwin" ? ofThisMac(systemPreferences) : { locale: process.env.LC_TIME || process.env.LANG }));
const RELEASE_DOWNLOAD_BASE_URL = "https://github.com/LABSJIDAI/jidai-agent/releases/latest/download";
const RELEASE_PAGE_URL = "https://github.com/LABSJIDAI/jidai-agent/releases/latest";
const DOCS_PAGE_URL = "https://github.com/LABSJIDAI/jidai-agent";
const applicationMenu = createApplicationMenu({
  appName: APP_NAME,
  docsUrl: DOCS_PAGE_URL,
  getWindow: () => createMainWindow(),
  closeBrowserTab: (host) => browserPanel?.closeFocusedBrowserTab(host) ?? false,
  // Read when the menu is installed, after the launch's debug port is known.
  helpDebugItems: () => remoteDebugMenuItems({
    packaged: app.isPackaged,
    port: remoteDebugPort,
    restart: (debugging) => runDetachedTask("restart for debugging from menu", () => restartForDebugging(debugging)),
  }),
});

let browserPanel = null;

// Keep each chat's chosen computer in app data outside the workspace.
// Advanced settings switch for demos; lasts until Jidai quits. The launch variable turns it on at start.
let computerRecordableOverlay = process.env.JIDAI_COMPUTER_USE_RECORDABLE_OVERLAY === "1";
const computerTargetsPath = () => path.join(app.getPath("userData"), "computer-use-targets.json");
// The System Settings entry macOS lists for computer use: the helper's own
// bundle, which takes responsibility for itself so grants never restart Jidai.
let computerPermissionEntry = null;
const computerHelperBundle = () => [process.resourcesPath, path.resolve(__dirname, "..", "resources")]
  .map((root) => root && path.join(root, "helpers", "Jidai Computer Use.app"))
  .find((candidate) => candidate && existsSync(candidate)) ?? null;
const readComputerPermissionEntry = () => (computerPermissionEntry ??= resolvePermissionEntry({ helperBundle: computerHelperBundle(), fallbackName: APP_NAME })
  .catch(() => ({ name: APP_NAME, bundleId: null, ours: false })));
const computerControl = createComputerControl({
  // App scripting drives Mac apps; Windows does not offer computer_script.
  // Blender reads the bridge from disk, so packaged builds unpack it beside app.asar.
  ...(process.platform !== "win32" ? { runScript: createComputerScripting({
    stateDir: path.join(app.getPath("userData"), "computer-scripting"),
    bridgeScript: path.join(__dirname, "computer-scripting", "jidai_blender.py").replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`),
  }) } : {}),
  // A chat's own output folder: computer saves there need no approval, so it must be a real
  // folder Jidai made, never a link to somewhere else.
  saveFolder: async (sessionId) => {
    const folder = chatOutputFolder(app.getPath("downloads"), sessionId);
    if (!folder) return null;
    await mkdir(folder, { recursive: true });
    const real = await realpath(folder);
    return real === folder && (await lstat(folder)).isDirectory() ? real : null;
  },
  // Where computer steps spend their time: on this computer, or waiting for the model.
  onTiming: (_sessionId, step) => console.info(`[computer] ${step.name} computer ${Math.round(step.computerMs)} ms${step.modelMs === undefined ? "" : ` · model ${Math.round(step.modelMs)} ms`}`),
  runProgram: async (request, host, signal) => (await import("@jidai/computer-use/runtime")).runComputerProgram(request, host, signal),
  browserTask: (request, options) => browserPanel?.browserTask(request, options) ?? Promise.resolve({ ok: false, code: "browser_unavailable" }),
  readRemoteFeatureEnabled: async () => true,
  // This computer first, then any configured VM (see computer-targets.mjs).
  adapters: [process.platform === "win32" ? createWindowsComputerAdapter({
    resourcesPath: process.resourcesPath,
    appRoot: path.resolve(__dirname, ".."),
  }) : createLocalComputerAdapter({
    resourcesPath: process.resourcesPath,
    appRoot: path.resolve(__dirname, ".."),
    installHelper: async (binary) => !app.isPackaged ? binary : installComputerHelper(binary, {
      helpersRoot: path.join(process.resourcesPath, "helpers"),
      directory: path.join(app.getPath("userData"), "computer-use"),
    }),
    permissionEntry: async () => (await readComputerPermissionEntry()).name,
    recordableOverlay: () => computerRecordableOverlay,
    diagnosticsDirectory: () => path.join(app.getPath("userData"), "logs"),
    onSetupReturn: async () => {
      const window = await createMainWindow();
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
      app.focus({ steal: true });
    },
  }), ...remoteComputerAdapters()],
  standing: {
    read: async () => {
      try {
        const saved = JSON.parse(await readFile(computerTargetsPath(), "utf8"));
        return {
          targets: saved?.targets && typeof saved.targets === "object" ? saved.targets : {},
          ...(typeof saved?.computer === "string" ? { computer: saved.computer } : {}),
        };
      } catch { return { targets: {} }; }
    },
    write: async (state) => {
      const target = computerTargetsPath();
      const temporary = `${target}.${process.pid}.tmp`;
      await writeFile(temporary, JSON.stringify(state), "utf8");
      await rename(temporary, target);
    },
  },
  permissionEntry: async () => {
    const entry = await readComputerPermissionEntry();
    return { name: entry.name, ours: entry.ours };
  },
  // Files and the clipboard between apps follow the organization's Agent permissions:
  // with no rule the agent goes ahead and nothing asks.
  movePolicy: ({ kind, sessionId }) => computerAgentPermissions.check({ kind, sessionId }),
  // The chat asks the person when the agent needs computer use it does not have yet.
  onRequest: (sessionId, request) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("jidai:computer:request", { sessionId, request });
  },
});
/** Computer use changes app consent; only the main Jidai window may ask. */
function assertComputerSender(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== mainWindow.webContents.mainFrame) {
    throw new Error("Computer use controls require the main Jidai window.");
  }
}

/** Rules come from the local server, which verifies the member's policy with Den. */
async function readComputerRules() {
  const server = await runtimeManager.jidaiServerInfo();
  if (!server.baseUrl || !(server.clientToken ?? server.ownerToken)) throw new Error("Jidai server unavailable");
  // loopback-fetch: the policy service is the locally managed Jidai server.
  const response = await fetch(`${server.baseUrl}/managed-policy/computer-rules`, {
    headers: { Authorization: `Bearer ${server.clientToken ?? server.ownerToken}` }, signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Computer rules unavailable");
  const payload = await response.json();
  return Array.isArray(payload?.rules) ? payload.rules : [];
}

const computerAgentPermissions = createComputerAgentPermissions({
  readRules: readComputerRules,
  confirm: async (rule) => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    const answer = await dialog.showMessageBox(mainWindow, {
      type: "question", buttons: ["Allow in this chat", "Cancel"], defaultId: 1, cancelId: 1,
      message: "Let the agent use your computer in this chat?",
      detail: `Your organization's agent permissions ask before agents use apps on this computer (set for ${rule.source}).`,
    });
    return answer.response === 0;
  },
});

/** @param {string} message */
function computerPolicyDenied(message) {
  return { ok: false, error: { code: "organization_policy_denied", message } };
}

/** The chat a call belongs to: a subagent's is the chat that started it, as the trusted bridge reports. */
const computerChatOf = (args) => typeof args?.rootSessionId === "string" && args.rootSessionId ? args.rootSessionId : args?.sessionId;

/** @param {string} sessionId */
async function checkComputerPermission(sessionId) {
  const decision = await computerAgentPermissions.check({ kind: "computer", sessionId });
  if (decision.effect === "deny") return computerPolicyDenied(decision.message);
  if (decision.effect === "ask" && !await computerAgentPermissions.approveComputer(sessionId, decision.rule)) {
    return computerPolicyDenied("Computer use was not approved in this chat. No action ran.");
  }
  return null;
}

const uiControlServer = createUiControlServer({
  app,
  appName: APP_NAME,
  appIdentifier: APP_IDENTIFIER,
  getWindow: () => createMainWindow(),
  browserTask: (args, options) => browserPanel?.browserTask(args, options) ?? { ok: false, code: "browser_unavailable" },
  redactPrivate: (texts) => redactPrivateTexts(texts),
  privateValueUse: (request, options) => privateValueUse.request(request, options),
  privateValuesOn: () => privateValues.enabled(),
  privateValueSources: () => privateValues.remembered(),
  computerTask: async (args, options) => {
    if (!["computer_status", "computer_close"].includes(args?.name)) {
      const denied = await checkComputerPermission(computerChatOf(args));
      if (denied) return denied;
    }
    return computerControl.execute(args, options);
  },
  computerProgram: async (args, options) => {
    if (args?.surface === "computer") {
      const denied = await checkComputerPermission(computerChatOf(args));
      if (denied) return denied;
    }
    return computerControl.program(args, options);
  },
  computerScript: async (args, options) => {
    const decision = await computerAgentPermissions.check({ kind: "script", sessionId: args?.sessionId });
    if (decision.effect === "deny") return computerPolicyDenied(decision.message);
    // A script can do whatever the person can, also run a command. So it is shown whole and asked about, each time.
    return computerControl.script(args, { ...options, approveEachScript: true });
  },
});

const terminalProcesses = new Map();
let nextTerminalId = 1;

function defaultTerminalShell() {
  if (process.platform === "win32") return process.env.COMSPEC || "powershell.exe";
  return process.env.SHELL || (process.platform === "darwin" ? "/bin/zsh" : "/bin/bash");
}

async function resolveTerminalCwd(cwd) {
  const fallback = os.homedir();
  if (typeof cwd !== "string" || !cwd.trim()) return fallback;
  const candidate = path.resolve(cwd);
  const info = await stat(candidate).catch(() => null);
  return info?.isDirectory() ? candidate : fallback;
}

function terminalForSender(event, terminalId) {
  const terminal = terminalProcesses.get(String(terminalId ?? ""));
  if (!terminal || terminal.webContentsId !== event.sender.id) return null;
  return terminal;
}

function killTerminal(terminalId) {
  const terminal = terminalProcesses.get(terminalId);
  if (!terminal) return;
  terminalProcesses.delete(terminalId);
  try { terminal.process.kill(); } catch { /* already gone */ }
}

function killTerminalsForWebContents(webContentsId) {
  for (const [terminalId, terminal] of terminalProcesses.entries()) {
    if (terminal.webContentsId === webContentsId) killTerminal(terminalId);
  }
}

// Production Electron shares the same on-disk state folder as the Tauri shell
// so in-place migration is a no-op for almost every file. Dev mode uses the
// separate dev identifier so it can run beside the production app.
//
// Dev profile precedence: JIDAI_ELECTRON_USERDATA (explicit profile path)
// wins over everything; then JIDAI_ELECTRON_APP_IDENTIFIER; then
// JIDAI_DEV_PROFILE in unpackaged dev; then the legacy identifier default.
app.setName(APP_NAME);
app.setAppUserModelId(APP_IDENTIFIER);
if (BLANK_SLATE_LAUNCH.homePath) app.setPath("home", BLANK_SLATE_LAUNCH.homePath);
const userDataPath = BLANK_SLATE_LAUNCH.userDataPath ?? resolveUserDataPath({
  appDataPath: app.getPath("appData"),
  appIdentifier: APP_IDENTIFIER,
  userDataOverride: process.env.JIDAI_ELECTRON_USERDATA,
});
app.setPath("userData", userDataPath);
const ownsProfile = app.requestSingleInstanceLock();
// Nothing is counted or reported, whatever a page asks for.
const analyticsAllowed = false;
const desktopStartupLog = createStartupLog({ directory: path.join(userDataPath, "logs") });
const desktopAnalytics = ownsProfile ? createDesktopAnalytics({
  directory: userDataPath,
  version: resolveAppVersion(app),
  allowed: analyticsAllowed,
  summarizeStartup: desktopStartupLog.summarize,
  fetchBatch: (destination, batch, signal) => postAnalyticsBatch(electronNet.fetch, destination, batch, signal),
}) : null;
let startupFailed = false;
const endAppReady = startupPhase("app.ready");
app.once("quit", () => desktopStartupLog.close());
const linuxDesktopIntegration = createLinuxDesktopIntegration({
  app,
  dialog,
  appName: APP_NAME,
  distribution: DESKTOP_DISTRIBUTION.flavor,
});

// Resolve and cache the app icon (reused for BrowserWindow + mac dock).
// Packaged builds ship icons via electron-builder config, but for `dev:electron`
// the Electron default icon is shown without this.
function resolveAppIconPath() {
  const candidates = [
    // Dev: match Tauri's separate dev icon so the dev app is visibly distinct.
    ...(isDevMode
      ? [
          path.resolve(__dirname, "../resources/icons/dev/icon.png"),
          path.resolve(__dirname, "../resources/icons/dev/128x128@2x.png"),
          path.resolve(__dirname, "../resources/icons/dev/icon-dev.icns"),
        ]
      : []),
    // Repo-relative path to the Electron resource icon set.
    path.resolve(__dirname, "../resources/icons/icon.png"),
    // Packaged Windows and Linux builds ship runtime icons via extraResources.
    path.join(process.resourcesPath ?? "", "icons", "linux", "512x512.png"),
    path.join(process.resourcesPath ?? "", "icons", "icon.png"),
  ];
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  return null;
}

function normalizeRuntimeArch(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (["arm64", "aarch64", "arm64e"].includes(normalized)) return "arm64";
  if (["x64", "x86_64", "amd64"].includes(normalized)) return "x64";
  return normalized || "unknown";
}

function isMacRunningUnderRosetta() {
  if (process.platform !== "darwin" || process.arch !== "x64") return false;
  try {
    return execFileSync("/usr/sbin/sysctl", ["-in", "sysctl.proc_translated"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim() === "1";
  } catch {
    return false;
  }
}

function resolveSystemArch() {
  if (process.platform === "darwin" && isMacRunningUnderRosetta()) return "arm64";
  if (process.platform === "win32") {
    return normalizeRuntimeArch(
      process.env.PROCESSOR_ARCHITEW6432 || process.env.PROCESSOR_ARCHITECTURE || os.arch(),
    );
  }
  if (typeof os.machine === "function") return normalizeRuntimeArch(os.machine());
  return normalizeRuntimeArch(os.arch());
}

function platformDownloadSlug() {
  if (process.platform === "darwin") return "mac";
  if (process.platform === "win32") return "win";
  return "linux";
}

function downloadAssetArch(arch) {
  if (process.platform === "linux" && arch === "x64") return "x86_64";
  return arch;
}

function downloadAssetExtension() {
  if (process.platform === "darwin") return "dmg";
  if (process.platform === "win32") return "exe";
  return "AppImage";
}

function updaterManifestName(arch) {
  if (process.platform === "darwin") return "latest-mac.yml";
  if (process.platform === "win32") return "latest.yml";
  return arch === "arm64" ? "latest-linux-arm64.yml" : "latest-linux.yml";
}

function archLabel(arch) {
  if (arch === "arm64") return "ARM";
  if (arch === "x64") return "Intel";
  return arch;
}

function parseUpdaterManifestFiles(raw) {
  const files = [];
  let current = null;
  for (const line of String(raw || "").split(/\r?\n/)) {
    const start = line.match(/^\s*-\s+url:\s*(.+?)\s*$/);
    if (start) {
      current = { url: start[1].trim().replace(/^['"]|['"]$/g, "") };
      files.push(current);
      continue;
    }
    const prop = line.match(/^\s{4}([A-Za-z][A-Za-z0-9_-]*):\s*(.+?)\s*$/);
    if (prop && current) {
      current[prop[1]] = prop[2].trim().replace(/^['"]|['"]$/g, "");
    }
  }
  return files.filter((file) => file.url);
}

function selectDownloadFile(files, arch) {
  const assetArch = downloadAssetArch(arch);
  const expected = `-${assetArch}-`;
  const extension = downloadAssetExtension();
  const matchingArch = files.filter((file) => file.url.includes(expected));
  return (
    matchingArch.find((file) => file.url.endsWith(`.${extension}`)) ||
    matchingArch.find((file) => file.url.endsWith(".zip")) ||
    matchingArch[0] ||
    null
  );
}

async function resolveCorrectArchitectureDownloadUrl(arch, version, assetName) {
  const manifestUrl = `${RELEASE_DOWNLOAD_BASE_URL}/${updaterManifestName(arch)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await electronNet.fetch(manifestUrl, {
      signal: controller.signal,
      headers: { Accept: "text/yaml, text/plain, */*" },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const rawManifest = await response.text();
    const selected = selectDownloadFile(parseUpdaterManifestFiles(rawManifest), arch);
    const resolved = resolveCompatibleArchitectureDownloadUrl({
      rawManifest,
      selectedUrl: selected?.url ?? null,
      version,
      assetName,
      releaseDownloadBaseUrl: RELEASE_DOWNLOAD_BASE_URL,
      runtime: { platform: process.platform },
    });
    if (!resolved.osSupport.supported) {
      const required = resolved.osSupport.minimumMacOSVersion
        ? `macOS ${resolved.osSupport.minimumMacOSVersion}`
        : `OS kernel ${resolved.osSupport.minimumSystemVersion}`;
      console.info(
        `[architecture] skipping latest download URL: requires ${required} (running ${resolved.osSupport.runningVersion ?? "unknown"})`,
      );
    }
    return resolved.url;
  } catch (error) {
    console.warn("[architecture] failed to resolve latest download URL", error);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function resolveArchitectureInfo() {
  const appArch = normalizeRuntimeArch(process.arch);
  const systemArch = resolveSystemArch();
  const version = app.getVersion();
  const targetArch = systemArch === "arm64" || systemArch === "x64" ? systemArch : appArch;
  const assetName = `jidai-${platformDownloadSlug()}-${downloadAssetArch(targetArch)}-${version}.${downloadAssetExtension()}`;
  // The public release manifest only matters when the installed build does not
  // match the machine; a matching install never shows a download, so it must
  // not contact the release host (an unactivated enterprise install in
  // particular has no business reaching anything before its Den is known).
  const latestDownloadUrl = appArch === systemArch
    ? null
    : await resolveCorrectArchitectureDownloadUrl(targetArch, version, assetName);
  const hasCorrectArchitectureDownload = Boolean(latestDownloadUrl);
  return {
    appArch,
    appArchLabel: archLabel(appArch),
    systemArch,
    systemArchLabel: archLabel(systemArch),
    mismatch: appArch !== systemArch && hasCorrectArchitectureDownload,
    platform: process.platform === "win32" ? "windows" : process.platform,
    version,
    downloadUrl: latestDownloadUrl || `${RELEASE_DOWNLOAD_BASE_URL}/${assetName}`,
    releaseUrl: RELEASE_PAGE_URL,
  };
}

const APP_ICON_PATH = resolveAppIconPath();
const APP_ICON_IMAGE = APP_ICON_PATH ? nativeImage.createFromPath(APP_ICON_PATH) : null;
const BRAND_ICON_MAX_BYTES = 2 * 1024 * 1024;
const BRAND_ICON_FETCH_TIMEOUT_MS = 10_000;
// Logo CDNs that expect a browser answer a browser.
const BRAND_ICON_FETCH_USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function scheduleBlankSlateProfileCleanup() {
  if (!BLANK_SLATE_LAUNCH.rootPath || process.platform === "win32") return;
  const child = spawn("/bin/sh", ["-c", 'while kill -0 "$0" 2>/dev/null; do sleep 1; done; rm -rf "$1"', String(process.pid), BLANK_SLATE_LAUNCH.rootPath], { detached: true, stdio: "ignore" });
  child.once("error", (error) => console.warn("[blank-slate] failed to schedule temporary profile cleanup", error));
  child.unref();
}
let brandIconApplySequence = 0;
let brandIconRuntimeState = { applied: false, sourceUrl: null, reason: null };

function websiteRulesInForcePath() {
  return path.join(app.getPath("userData"), "agent-permissions-website-rules-in-force");
}

function brandIconCachePath() {
  return path.join(app.getPath("userData"), "brand-icon.png");
}

function brandIconSidecarPath() {
  return path.join(app.getPath("userData"), "brand-icon.json");
}

function brandIconWindowsPath() {
  return path.join(app.getPath("userData"), "brand-icon.ico");
}

function defaultAppWindowsIconPath() {
  return path.join(app.getPath("userData"), "jidai-stock.ico");
}

let cachedWindowsProgramsPath = null;
function windowsProgramsPath() {
  if (cachedWindowsProgramsPath) return cachedWindowsProgramsPath;
  const userProfile = app.getPath("userData").split(/[\\/]AppData[\\/]/i)[0];
  cachedWindowsProgramsPath = path.join(userProfile, "AppData", "Roaming", "Microsoft", "Windows", "Start Menu", "Programs");
  return cachedWindowsProgramsPath;
}

function windowsBrandShortcutPath() {
  return path.join(windowsProgramsPath(), windowsBrandShortcutFileName(currentDisplayAppName));
}

function windowsInstalledShortcutPath() {
  return path.join(windowsProgramsPath(), windowsInstalledShortcutFileName(APP_NAME));
}

function windowsBrandShortcutMarkerPath() {
  return path.join(app.getPath("userData"), "windows-brand-shortcut.txt");
}

function windowsExecutablePath() {
  return windowsInstalledExecutablePath({
    packaged: app.isPackaged,
    execPath: app.getPath("exe"),
    resourcesPath: process.resourcesPath,
    shortcutPath: windowsBrandShortcutPath(),
  });
}

async function readWindowsBrandShortcutMarker() {
  return (await readWindowsShortcutMarker(windowsBrandShortcutMarkerPath())).shortcutPath;
}

let resolveShortcutWindowReady;
let resolveShortcutRuntimeReady;
const shortcutWindowReady = new Promise((resolve) => { resolveShortcutWindowReady = resolve; });
const shortcutRuntimeReady = new Promise((resolve) => { resolveShortcutRuntimeReady = resolve; });
const scheduleWindowsShortcut = createWindowsShortcutScheduler({
  ready: () => Promise.all([shortcutWindowReady, shortcutRuntimeReady]),
});

function registerWindowsBrandShortcut(appId, appIconPath) {
  if (process.platform !== "win32") return;
  scheduleWindowsShortcut({
    shell,
    shortcutPath: windowsBrandShortcutPath(),
    installedShortcutPath: windowsInstalledShortcutPath(),
    markerPath: windowsBrandShortcutMarkerPath(),
    details: windowsBrandShortcutDetails({
      target: windowsExecutablePath(),
      appId,
      appIconPath,
      appName: currentDisplayAppName,
    }),
  });
}

async function removeWindowsBrandShortcut() {
  if (process.platform !== "win32") return;
  const shortcutPath = await readWindowsBrandShortcutMarker();
  if (shortcutPath) await rm(shortcutPath, { force: true });
  await rm(windowsBrandShortcutMarkerPath(), { force: true });
}

function resolveBrandIconImage() {
  try {
    const cachePath = brandIconCachePath();
    if (!existsSync(cachePath)) return null;
    const image = nativeImage.createFromPath(cachePath);
    return image && !image.isEmpty() ? image : null;
  } catch {
    return null;
  }
}

function brandIconFailure(reason, error) {
  const detail = error instanceof Error ? error.message : String(error ?? "");
  console.warn(`[brand-icon] ${reason}${detail ? `: ${detail}` : ""}`);
  return { ok: false, reason };
}

function recordBrandIconResult(result, sourceUrl) {
  if (result.ok) {
    brandIconRuntimeState = {
      applied: typeof sourceUrl === "string",
      sourceUrl: typeof sourceUrl === "string" ? sourceUrl : null,
      reason: null,
    };
  } else {
    brandIconRuntimeState = { ...brandIconRuntimeState, reason: result.reason ?? "apply-failed" };
  }
  return result;
}

async function applyAppIconImage(image, { taskbarIconPath = null, taskbarAppId = APP_IDENTIFIER } = {}) {
  if (!image || image.isEmpty()) return brandIconFailure("invalid-image");
  try {
    if (process.platform === "darwin") {
      if (!app.dock) return brandIconFailure("dock-unavailable");
      app.dock.setIcon(image);
      return { ok: true };
    }

    if (process.platform === "win32") {
      if (!taskbarIconPath || !existsSync(taskbarIconPath)) {
        return brandIconFailure("taskbar-icon-missing");
      }
      if (!mainWindow) return { ok: true };
      await applyWindowsTaskbarIcon(mainWindow, {
        image,
        appId: taskbarAppId,
        appIconPath: taskbarIconPath,
        relaunchCommand: windowsExecutablePath(),
        relaunchDisplayName: currentDisplayAppName,
      });
    } else {
      if (!mainWindow) return brandIconFailure("window-unavailable");
      mainWindow.setIcon(image);
    }
    return { ok: true };
  } catch (error) {
    return brandIconFailure("os-apply-failed", error);
  }
}

async function applyDefaultAppIconImage(expectedSequence = null) {
  let image = APP_ICON_IMAGE;
  let taskbarIconPath = null;
  if (process.platform === "darwin") {
    // Packaged macOS builds have no loose default icon file (APP_ICON_IMAGE
    // is null), so reset the dock via dock.setIcon(null) to restore the
    // bundle icon instead of silently leaving the branded icon in place.
    if (expectedSequence !== null && expectedSequence !== brandIconApplySequence) {
      return { ok: false, reason: "stale" };
    }
    try {
      const result = resetMacDockIcon(app.dock, image);
      return result.ok ? result : brandIconFailure(result.reason);
    } catch (error) {
      return brandIconFailure("os-apply-failed", error);
    }
  }
  if (process.platform === "win32") {
    try {
      // The queued stock registration replaces/removes the old brand shortcut.
      // Do not erase its marker on every config reconciliation.
      app.setAppUserModelId(APP_IDENTIFIER);
    } catch (error) {
      return brandIconFailure("shortcut-remove-failed", error);
    }
    if (image && !image.isEmpty()) {
      try {
        taskbarIconPath = defaultAppWindowsIconPath();
        await writeWindowsIconFile(image, taskbarIconPath);
      } catch (error) {
        return brandIconFailure("stock-icon-unavailable", error);
      }
    } else {
      try {
        const executableIcon = await app.getFileIcon(process.execPath, { size: "large" });
        if (executableIcon && !executableIcon.isEmpty()) image = executableIcon;
        taskbarIconPath = process.execPath;
      } catch (error) {
        return brandIconFailure("stock-icon-unavailable", error);
      }
    }
  }
  if (!image || image.isEmpty()) {
    // Linux: the packaged window/launcher icon is managed by the desktop
    // integration, so a missing loose icon is a safe no-op.
    return process.platform === "win32" ? brandIconFailure("stock-icon-unavailable") : { ok: true };
  }
  if (process.platform === "win32" && taskbarIconPath) {
    try {
      registerWindowsBrandShortcut(APP_IDENTIFIER, taskbarIconPath);
    } catch (error) {
      return brandIconFailure("shortcut-write-failed", error);
    }
  }
  if (expectedSequence !== null && expectedSequence !== brandIconApplySequence) {
    return { ok: false, reason: "stale" };
  }
  return applyAppIconImage(image, {
    taskbarIconPath,
    taskbarAppId: APP_IDENTIFIER,
  });
}

async function focusMainWindowFromNotification() {
  const win = await createMainWindow();
  if (win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/**
 * @param {unknown} input
 * @returns {import("@jidai/types/desktop-ipc").DesktopNotificationResult}
 */
function showDesktopNotification(input) {
  if (!ElectronNotification.isSupported()) {
    return { ok: false, reason: "notifications unsupported" };
  }

  const record = input && typeof input === "object" ? input : {};
  const title = String(Reflect.get(record, "title") ?? "").trim();
  if (!title) {
    return { ok: false, reason: "missing title" };
  }

  const body = String(Reflect.get(record, "body") ?? "").trim();
  const icon = resolveBrandIconImage() ?? APP_ICON_IMAGE;
  const options = {
    title,
    ...(body ? { body } : {}),
    ...(Reflect.get(record, "silent") === true ? { silent: true } : {}),
    ...(icon && !icon.isEmpty() ? { icon } : {}),
  };

  try {
    const notification = new ElectronNotification(options);
    notification.on("click", () => {
      runDetachedTask("focus window from notification", focusMainWindowFromNotification);
    });
    notification.show();
    return { ok: true };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "failed to show notification";
    return { ok: false, reason };
  }
}

async function readBrandIconSidecar() {
  try {
    const parsed = JSON.parse(await readFile(brandIconSidecarPath(), "utf8"));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function readBrandIconSidecarSourceUrlSync() {
  try {
    const parsed = JSON.parse(readFileSync(brandIconSidecarPath(), "utf8"));
    return parsed && typeof parsed === "object" && typeof parsed.sourceUrl === "string"
      ? parsed.sourceUrl
      : null;
  } catch {
    return null;
  }
}

async function clearBrandIconCache() {
  await Promise.all([
    rm(brandIconCachePath(), { force: true }),
    rm(brandIconSidecarPath(), { force: true }),
    rm(brandIconWindowsPath(), { force: true }),
  ]);
}

function normalizeBrandIconSourceUrl(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? trimmed : null;
  } catch {
    return null;
  }
}

async function fetchBrandIconBuffer(sourceUrl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), BRAND_ICON_FETCH_TIMEOUT_MS);
  try {
    const response = await electronNet.fetch(sourceUrl, {
      signal: controller.signal,
      credentials: "omit",
      cache: "no-store",
      headers: {
        "user-agent": BRAND_ICON_FETCH_USER_AGENT,
        accept: "image/*,*/*",
      },
    });
    if (!response.ok) return { ok: false, reason: "http-status" };

    const contentLength = Number(response.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > BRAND_ICON_MAX_BYTES) {
      return { ok: false, reason: "too-large" };
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength > BRAND_ICON_MAX_BYTES) {
      return { ok: false, reason: "too-large" };
    }
    return { ok: true, buffer };
  } catch (error) {
    return { ok: false, reason: error?.name === "AbortError" ? "timeout" : "fetch-failed" };
  } finally {
    clearTimeout(timeout);
  }
}

function brandIconImageRejectionReason(image) {
  if (!image || image.isEmpty()) return "invalid-image";
  const size = image.getSize();
  if (size.width < 64 || size.height < 64) return "too-small";
  const aspectRatio = size.width / size.height;
  if (aspectRatio < 1 / 1.5 || aspectRatio > 1.5) return "invalid-aspect";
  return null;
}

async function writeBrandIconCache(image, sourceUrl) {
  const cachePath = brandIconCachePath();
  const sidecarPath = brandIconSidecarPath();
  const windowsPath = brandIconWindowsPath();
  const suffix = `${process.pid}-${Date.now()}`;
  const cacheTempPath = `${cachePath}.${suffix}.tmp`;
  const sidecarTempPath = `${sidecarPath}.${suffix}.tmp`;
  const windowsTempPath = `${windowsPath}.${suffix}.tmp`;
  const windowsIcon = process.platform === "win32" ? windowsIconFromNativeImage(image) : null;
  try {
    await mkdir(path.dirname(cachePath), { recursive: true });
    await writeFile(cacheTempPath, image.toPNG());
    if (windowsIcon) await writeFile(windowsTempPath, windowsIcon);
    await writeFile(sidecarTempPath, JSON.stringify({
      sourceUrl,
      appliedAt: new Date().toISOString(),
      appVersion: app.getVersion(),
    }, null, 2), "utf8");
    await rename(cacheTempPath, cachePath);
    if (windowsIcon) await rename(windowsTempPath, windowsPath);
    await rename(sidecarTempPath, sidecarPath);
  } catch (error) {
    await Promise.all([
      rm(cacheTempPath, { force: true }),
      rm(sidecarTempPath, { force: true }),
      rm(windowsTempPath, { force: true }),
    ]).catch(() => undefined);
    throw error;
  }
}

async function writeWindowsIconFile(image, destination) {
  const tempPath = `${destination}.${process.pid}-${Date.now()}.tmp`;
  try {
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(tempPath, windowsIconFromNativeImage(image));
    await rename(tempPath, destination);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

async function ensureWindowsBrandIcon(image) {
  if (process.platform !== "win32") return null;
  const windowsPath = brandIconWindowsPath();
  if (!existsSync(windowsPath)) await writeWindowsIconFile(image, windowsPath);
  return windowsPath;
}

function registerWindowsDisplayShortcut() {
  if (process.platform !== "win32") return;
  runDetachedTask("prepare Windows shortcut icon", async () => {
    await Promise.all([shortcutWindowReady, shortcutRuntimeReady]);
    await prepareWindowsDisplayShortcut();
  });
}

async function prepareWindowsDisplayShortcut() {
  const sidecar = await readBrandIconSidecar();
  const sourceUrl = typeof sidecar?.sourceUrl === "string" ? sidecar.sourceUrl : null;
  const brandedImage = sourceUrl ? resolveBrandIconImage() : null;
  if (brandedImage && sourceUrl) {
    const iconPath = await ensureWindowsBrandIcon(brandedImage);
    registerWindowsBrandShortcut(windowsBrandAppUserModelId(APP_IDENTIFIER, sourceUrl), iconPath);
    return;
  }
  const stockImage = APP_ICON_IMAGE ?? await app.getFileIcon(windowsExecutablePath(), { size: "large" });
  const iconPath = defaultAppWindowsIconPath();
  await writeWindowsIconFile(stockImage, iconPath);
  registerWindowsBrandShortcut(APP_IDENTIFIER, iconPath);
}

async function applyCachedBrandIcon(image, sourceUrl, expectedSequence = null) {
  let taskbarIconPath = null;
  let taskbarAppId = APP_IDENTIFIER;
  try {
    taskbarIconPath = await ensureWindowsBrandIcon(image);
    if (process.platform === "win32") {
      taskbarAppId = windowsBrandAppUserModelId(APP_IDENTIFIER, sourceUrl);
      registerWindowsBrandShortcut(taskbarAppId, taskbarIconPath);
      app.setAppUserModelId(taskbarAppId);
    }
  } catch (error) {
    if (expectedSequence !== null && expectedSequence !== brandIconApplySequence) {
      return { ok: false, reason: "stale" };
    }
    return recordBrandIconResult(brandIconFailure("write-failed", error), sourceUrl);
  }
  if (expectedSequence !== null && expectedSequence !== brandIconApplySequence) {
    return { ok: false, reason: "stale" };
  }
  return recordBrandIconResult(await applyAppIconImage(image, {
    taskbarIconPath,
    taskbarAppId,
  }), sourceUrl);
}

async function applyBrandIconUrl(value) {
  const sequence = ++brandIconApplySequence;
  if (value === null) {
    const result = await applyDefaultAppIconImage(sequence);
    if (result.reason === "stale") return result;
    const applied = recordBrandIconResult(result, null);
    if (!applied.ok) return applied;
    try {
      await clearBrandIconCache();
      return applied;
    } catch (error) {
      return recordBrandIconResult(brandIconFailure("clear-failed", error), null);
    }
  }

  const sourceUrl = normalizeBrandIconSourceUrl(value);
  if (!sourceUrl) return recordBrandIconResult(brandIconFailure("invalid-url"), null);

  const sidecar = await readBrandIconSidecar();
  const cachedImage = resolveBrandIconImage();
  if (sidecar?.sourceUrl === sourceUrl && cachedImage) {
    return applyCachedBrandIcon(cachedImage, sourceUrl, sequence);
  }

  const fetched = await fetchBrandIconBuffer(sourceUrl);
  if (sequence !== brandIconApplySequence) return { ok: false, reason: "stale" };
  if (!fetched.ok) return recordBrandIconResult(brandIconFailure(fetched.reason), sourceUrl);

  const image = nativeImage.createFromBuffer(fetched.buffer);
  const rejectionReason = brandIconImageRejectionReason(image);
  if (rejectionReason) return recordBrandIconResult(brandIconFailure(rejectionReason), sourceUrl);

  try {
    await writeBrandIconCache(image, sourceUrl);
  } catch (error) {
    if (sequence !== brandIconApplySequence) return { ok: false, reason: "stale" };
    return recordBrandIconResult(brandIconFailure("write-failed", error), sourceUrl);
  }
  if (sequence !== brandIconApplySequence) {
    const latestSidecar = await readBrandIconSidecar();
    if (latestSidecar?.sourceUrl === sourceUrl) {
      await clearBrandIconCache().catch(() => undefined);
    }
    return { ok: false, reason: "stale" };
  }
  return applyCachedBrandIcon(image, sourceUrl, sequence);
}

async function getBrandIconState() {
  return { ...brandIconRuntimeState };
}

const INITIAL_BRAND_ICON_IMAGE = resolveBrandIconImage();
const INITIAL_APP_ICON_IMAGE = INITIAL_BRAND_ICON_IMAGE ?? APP_ICON_IMAGE;
if (INITIAL_BRAND_ICON_IMAGE) {
  // The renderer's level-based reconcile compares getBrandIconState() with
  // the fresh org config. Record that a cached brand icon is restored at
  // boot so a clear whose edge the renderer missed still resets the icon.
  brandIconRuntimeState = {
    applied: true,
    sourceUrl: readBrandIconSidecarSourceUrlSync(),
    reason: null,
  };
}
if (process.platform === "darwin" && INITIAL_APP_ICON_IMAGE && !INITIAL_APP_ICON_IMAGE.isEmpty() && app.dock) {
  app.dock.setIcon(INITIAL_APP_ICON_IMAGE);
}

// Expose the Chrome DevTools Protocol for local debugging and test harnesses.
// Use JIDAI_ELECTRON_REMOTE_DEBUG_PORT to pin a specific port; a packaged app
// opens one only then.
// Must resolve before app.commandLine.appendSwitch (before `ready`).
const remoteDebugPort = await resolveRemoteDebugPort({
  packaged: app.isPackaged,
  // The environment variable, or Chromium's own switch: Help > Restart with
  // Debugging restarts the app with that switch.
  requested: process.env.JIDAI_ELECTRON_REMOTE_DEBUG_PORT?.trim() || app.commandLine.getSwitchValue("remote-debugging-port"),
});
if (remoteDebugPort > 0) {
  app.commandLine.appendSwitch("remote-debugging-port", String(remoteDebugPort));
  app.commandLine.appendSwitch("remote-debugging-address", "127.0.0.1");
  // Publish the resolved port; child processes (and the shells they spawn)
  // inherit it through the environment.
  process.env.JIDAI_ELECTRON_REMOTE_DEBUG_PORT = String(remoteDebugPort);
} else {
  delete process.env.JIDAI_ELECTRON_REMOTE_DEBUG_PORT;
}
if (isDevMode && !app.isPackaged) {
  const cdpAddress = remoteDebugPort > 0 ? `http://127.0.0.1:${remoteDebugPort}` : "disabled";
  console.log(`[jidai] dev profile=${app.getPath("userData")} cdp=${cdpAddress}`);
}

// Apply extra Chromium flags from ELECTRON_EXTRA_LAUNCH_ARGS.
// Used in headless/Daytona environments to pass e.g. --disable-gpu.
const extraLaunchArgs = (process.env.ELECTRON_EXTRA_LAUNCH_ARGS ?? "").trim();
if (extraLaunchArgs) {
  for (const arg of extraLaunchArgs.split(/\s+/)) {
    const cleaned = arg.replace(/^--/, "");
    if (!cleaned) continue;
    const eqIdx = cleaned.indexOf("=");
    if (eqIdx > 0) {
      app.commandLine.appendSwitch(cleaned.slice(0, eqIdx), cleaned.slice(eqIdx + 1));
    } else {
      app.commandLine.appendSwitch(cleaned);
    }
  }
}
configureFakeMediaForTests(app, envFlagEnabled("JIDAI_ELECTRON_FAKE_MEDIA"));
const DEFAULT_DEN_BASE_URL = "https://cloud.invalid";
const DEFAULT_LOCAL_BASE_URL = "http://127.0.0.1:4096";

function envFlagEnabled(name) {
  const value = process.env[name]?.trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes" || value === "on";
}

const IDLE_ENGINE_INFO = Object.freeze({
  running: false,
  runtime: "direct",
  managedByServer: false,
  baseUrl: null,
  projectDir: null,
  hostname: null,
  port: null,
  engineUsername: null,
  enginePassword: null,
  pid: null,
  lastStdout: null,
  lastStderr: null,
});

const IDLE_JIDAI_SERVER_INFO = Object.freeze({
  running: false,
  host: null,
  port: null,
  baseUrl: null,
  clientToken: null,
  ownerToken: null,
  hostToken: null,
  logFilePath: null,
  pid: null,
  lastStdout: null,
  lastStderr: null,
});

const IDLE_ROUTER_INFO = Object.freeze({
  running: false,
  version: null,
  workspacePath: null,
  engineUrl: null,
  healthPort: null,
  pid: null,
  lastStdout: null,
  lastStderr: null,
});

let mainWindow = null;
let mainWindowInView = null;
const nativeContextMenus = createNativeContextMenus({ Menu, clipboard, getWindow: () => mainWindow });

const browserUploadPermissions = createBrowserUploadPermissions({
  store: createBrowserUploadGrantStore({ directory: path.join(app.getPath("userData"), "browser-file-grants") }),
  readPolicy: async () => {
    const server = await runtimeManager.jidaiServerInfo();
    if (!server.baseUrl || !(server.clientToken ?? server.ownerToken)) throw new Error("Jidai server unavailable");
    // loopback-fetch: the trusted local service verifies the current Den organization, member and rollout.
    const response = await fetch(`${server.baseUrl}/managed-policy/browser-upload-permissions`, {
      headers: { Authorization: `Bearer ${server.clientToken ?? server.ownerToken}` }, signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error("Your organization's file-sharing permissions could not be verified. Reconnect and try again.");
    return response.json();
  },
  requestFiles: (request, options) => computerControl.requestBrowserFiles(request, options),
  legacyApprove: (sessionId, request, signal) => computerControl.approveFiles({ sessionId, app: request.app, files: request.files }, { signal }),
  chooseFolder: async (origin) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: `Allow uploads from this folder to ${origin}`,
      message: `Agents may share readable files in this folder and its subfolders with ${origin}, across your chats and Slack-started tasks on this computer. You can remove this permission in Settings.`,
      buttonLabel: "Remember folder",
      properties: ["openDirectory"],
    });
    return result.canceled ? null : result.filePaths[0] ?? null;
  },
});

// Secrets the person enters for the agent's built-in browser. Enrollment
// keeps values in this process, never in configuration, logs, tool arguments or child environments.
const browserSecrets = createBrowserSecrets();
let browserSecretsEnabled = true;
async function setBrowserSecretsEnabled(requested) {
  if (!requested) {
    if (browserSecretsEnabled) browserSecrets.clear();
    browserSecretsEnabled = false;
    return false;
  }
  browserSecretsEnabled = true;
  return true;
}
// Fields filled with a value the agent never sees (`privateValues`): from a command the person approves
// or from what they paste into the card. The local server verifies the signed-in member's rollout and their
// organization's rules with Den; this process asks it directly and trusts nothing the app window reports.
const privateValues = createPrivateValues({
  readPolicy: async (fresh) => {
    const server = await runtimeManager.jidaiServerInfo();
    if (!server.baseUrl || !(server.clientToken ?? server.ownerToken)) throw new Error("Jidai server unavailable");
    // loopback-fetch: the local policy service verifies the signed-in Den identity.
    const response = await fetch(`${server.baseUrl}/managed-policy/private-values${fresh ? "" : "?cached=1"}`, {
      headers: { Authorization: `Bearer ${server.clientToken ?? server.ownerToken}` }, signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("Private value policy unavailable");
    return response.json();
  },
  onChange: (sessionId) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("jidai:computer:private-values", { sessionId });
  },
  onRecord: (record) => {
    void (async () => {
      const report = privateValueReport(record, randomUUID());
      if (!report) return;
      const server = await runtimeManager.jidaiServerInfo();
      const token = server.clientToken ?? server.ownerToken;
      if (!server.baseUrl || !token) return;
      // loopback-fetch: the local policy service sends only the fill metadata to Den.
      const response = await fetch(`${server.baseUrl}/managed-policy/private-values/record`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(report),
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      await response.body?.cancel();
    })().catch(() => undefined);
  },
  // A choice the person kept, ended or removed, for the organization's audit log: what kind, and for which program
  // or site. Never a value, an argument or a path.
  onEvent: (changed) => {
    void (async () => {
      const server = await runtimeManager.jidaiServerInfo();
      const token = server.clientToken ?? server.ownerToken;
      if (!server.baseUrl || !token) return;
      // loopback-fetch: the local policy service sends only this metadata to Den.
      const response = await fetch(`${server.baseUrl}/managed-policy/private-values/event`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(privateValueEventReport(changed, randomUUID())),
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      await response.body?.cancel();
    })().catch(() => undefined);
  },
  switches: createPrivateValueSwitchStore({ file: path.join(app.getPath("userData"), "private-values.json") }),
  // Each "Always" and each remembered command, per signed-in member, on this computer only. No value is in it.
  standing: createPrivateValueStandingStore({ directory: path.join(app.getPath("userData"), "private-value-standing") }),
  approveValues: (sessionId, request, signal) => computerControl.approveValues({ sessionId, site: request.site, use: request.use, fills: request.fills, limits: request.limits }, { signal }),
  grants: { list: () => computerControl.listValueGrants(), remove: (id) => computerControl.removeValueGrant(id) },
  secrets: browserSecrets,
});
const redactPrivateTexts = createPrivateTextFilter({ secrets: browserSecrets, enabled: privateValues.enabled });
/** This app's environment with the PATH the person's own tools are on; an app started from the Finder has a bare one. */
function valueCommandEnv() {
  const env = { ...process.env };
  const key = Object.keys(env).find((name) => name.toUpperCase() === "PATH") ?? "PATH";
  const found = enrichedPath([], env[key]);
  if (found) env[key] = found;
  return env;
}
// Private values given to a program or one https request (`use_private_values`). It needs no browser: the same
// store keeps and replaces the values, the same rules and card decide, and each command that prints a value runs
// here, as the person, from their home folder.
const privateValueUse = createPrivateValueUse({
  secrets: browserSecrets,
  enabled: privateValues.enabled,
  approveValues: (sessionId, request, signal) => privateValues.approve(sessionId, request, signal),
  noteValueFill: (sessionId, fill) => privateValues.note(sessionId, fill),
  runValueCommand: (command, signal, unlock) => runValueCommand(command, { env: { ...valueCommandEnv(), ...unlock }, cwd: app.getPath("home"), signal }),
  onFailure: ({ code, detail }) => console.error(`[private-values] use failed code=${code} detail=${detail}`),
});
/** @param {unknown} kind @returns {kind is "password" | "code" | "token"} */
const isBrowserSecretKind = (kind) => kind === "password" || kind === "code" || kind === "token";
/** A secret is entered, listed and removed only from the main Jidai window, never from a page or another window. */
function assertBrowserSecretsSender(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== mainWindow.webContents.mainFrame) {
    throw new Error("Browser secrets require the main Jidai window.");
  }
}

browserPanel = createBrowserPanel({
  // Organization policy is checked before any remembered or in-chat consent.
  approveFiles: (sessionId, request, signal) => browserUploadPermissions.approve(sessionId, request, signal),
  // A password or code is typed only on a site the person confirmed in the chat.
  approveCredential: (sessionId, request, signal) => computerControl.approveCredential({ sessionId, site: request.site }, { signal }),
  secrets: browserSecrets,
  secretsEnabled: async () => browserSecretsEnabled && await setBrowserSecretsEnabled(true),
  // A secret is entered only after the person confirmed this secret for this exact site, each time.
  approveSecret: async (sessionId, request, signal) => isBrowserSecretKind(request.kind)
    && computerControl.approveCredential({ sessionId, site: request.site, secret: { label: request.label, kind: request.kind, field: request.field } }, { signal }),
  valuesEnabled: privateValues.enabled,
  approveValues: (sessionId, request, signal) => privateValues.approve(sessionId, request, signal),
  noteValueFill: (sessionId, fill) => privateValues.note(sessionId, fill),
  // The approved command runs here, as the person, from their home folder: never in the agent's shell, so what
  // it prints reaches only the secret store and the page. Its PATH is the one the person's terminal tools are on.
  runValueCommand: (command, signal, unlock) => runValueCommand(command, { env: { ...valueCommandEnv(), ...unlock }, cwd: app.getPath("home"), signal }),
  showNativeContextMenu: nativeContextMenus.show,
  closeNativeContextMenu: nativeContextMenus.close,
  remoteDebugPort,
  getWindow: () => mainWindow,
  // Whether website rules were ever in force on this computer. Kept across
  // restarts and sign-outs, so the browser opens no page before the first
  // verified answer; computers that never had them see no change.
  websiteRulesWereInForce: existsSync(websiteRulesInForcePath()),
  onWebsiteRulesInForce: () => {
    try {
      writeFileSync(websiteRulesInForcePath(), "1", { mode: 0o600 });
    } catch {
      // Without the record the next start opens pages until rules arrive, as before.
    }
  },
  // The member's website rules, read from the local Jidai server (which
  // verifies them with Den), never taken from the app window.
  readWebsiteRules: async () => {
    const server = await runtimeManager.jidaiServerInfo();
    if (!server.baseUrl || !(server.clientToken ?? server.ownerToken)) throw new Error("Jidai server unavailable");
    // loopback-fetch: the policy service is the locally managed Jidai server.
    const response = await fetch(`${server.baseUrl}/managed-policy/website-rules`, {
      headers: { Authorization: `Bearer ${server.clientToken ?? server.ownerToken}` }, signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error("Website rules unavailable");
    const payload = await response.json();
    return Array.isArray(payload?.rules) ? payload.rules : [];
  },
});

const workspaceStore = createWorkspaceStore({
  app,
  defaultDenBaseUrl: DEFAULT_DEN_BASE_URL,
});

const desktopTransfers = createDesktopTransferRegistry();

function normalizePlatform(value) {
  if (value === "darwin" || value === "linux") return value;
  if (value === "win32") return "windows";
  return "linux";
}

function globalEngineRoot() {
  return globalEngineConfigDir();
}

function execResult(ok, stdout = "", stderr = "", status = ok ? 0 : 1) {
  return { ok, status, stdout, stderr };
}

async function pathExists(targetPath) {
  try {
    await stat(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function isDirectory(targetPath) {
  try {
    return (await stat(targetPath)).isDirectory();
  } catch {
    return false;
  }
}

function validateSkillName(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(trimmed)) {
    throw new Error("skill name must be kebab-case");
  }
  return trimmed;
}

// Started the first time an engine is to follow the computer's proxy
// settings, and kept for the life of the app: engines hold its address.
let systemProxyRelay;
const engineSystemProxyEnv = async () => {
  await app.whenReady();
  systemProxyRelay ??= createSystemProxyRelay({
    resolveProxy: (url) => session.defaultSession.resolveProxy(url),
    log: (message) => console.log(message),
  }).start();
  try {
    return systemProxyRelayEnv((await systemProxyRelay).url);
  } catch (error) {
    systemProxyRelay = undefined;
    throw error;
  }
};
const runtimeManager = createRuntimeManager({
  app,
  desktopRoot: path.resolve(__dirname, ".."),
  listLocalWorkspacePaths: () => workspaceStore.listLocalWorkspacePaths(),
  engineSystemProxyEnv,
  onDesktopUpdateModeAnswered: () => updateGrace.consume(),
  trustedDenOrigin: async () => updatePolicyDenOrigin(await workspaceStore.getDesktopBootstrapConfig()),
  // This callback stays in Electron's main process. Engine tools and shell
  // commands cannot approve a Drive write by replaying a token or HTTP reply.
  driveFileApproval: async ({ provider, action, path: filePath, name, fileId, webViewLink, mode }) => {
    const win = await createMainWindow();
    const saving = action === "push";
    const microsoft = provider === "microsoft-365";
    const service = microsoft ? "OneDrive or SharePoint" : "Google Drive";
    const label = saving ? (mode === "copy" ? "Save a copy" : microsoft ? "Save to Microsoft 365" : "Save to Drive") : action === "pull" ? (microsoft ? "Download from Microsoft 365" : "Download from Drive") : "Discard local edits";
    const identity = `${service}: ${name}\nFile ID: ${fileId}${webViewLink ? `\n${webViewLink}` : ""}`;
    const { response } = await dialog.showMessageBox(win, {
      type: "question",
      message: action === "overwrite" ? `Replace the local copy of ${name}?` : `${label}: ${name}`,
      detail: saving
        ? `${identity}\n\n${filePath}\n\n${mode === "copy" ? `Creates a new file next to the original in ${service}.` : `Replaces the file in ${service}. People with access to it will see your changes.`}`
        : `${identity}\n\n${filePath}\n\n${action === "pull" ? "Downloads this file from your connected account into the workspace." : `Discards the local edits and downloads the current ${service} file.`}`,
      buttons: ["Cancel", label], defaultId: 0, cancelId: 0, noLink: true,
    });
    return response === 1;
  },
  // When JIDAI_ENCRYPTION_KEY is set, skip the safeStorage provider so it does not shadow the documented env override used by CI/headless/enterprise.
  localManagedMcpVaultKey: process.env.JIDAI_ENCRYPTION_KEY?.trim()
    ? undefined
    : createDesktopVaultKeyProvider({
        filePath: path.join(app.getPath("userData"), "local-managed-mcp-vault-key.bin"),
        loadSafeStorage: () => require("electron").safeStorage,
      }),
});
let runtimeDisposedForQuit = false;
let runtimeDisposeInProgress = false;
let runtimeBootstrapPromise = null;

const SHUTDOWN_SCREEN_HTML = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body { height: 100%; margin: 0; background: #0b0b0f; color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
      body { display: grid; place-items: center; }
      main { display: grid; gap: 10px; justify-items: center; }
      .spinner { width: 22px; height: 22px; border: 2px solid rgba(244,244,245,.25); border-top-color: #f4f4f5; border-radius: 50%; animation: spin .9s linear infinite; }
      .title { font-size: 15px; font-weight: 600; }
      .body { font-size: 13px; color: #a1a1aa; }
      @keyframes spin { to { transform: rotate(360deg); } }
    </style>
  </head>
  <body>
    <main>
      <div class="spinner" aria-hidden="true"></div>
      <div class="title">Stopping Jidai services</div>
      <div class="body">Closing local workers and background services...</div>
    </main>
  </body>
</html>`;

// Replace the current document in place. Navigating to a data: URL instead
// spawns a speculative renderer process, and Electron aborts any child launch
// with CHECK_EQ(program, child_path) once the app bundle is gone from disk.
function showShutdownScreen() {
  const win = mainWindow;
  if (!win || win.isDestroyed()) return;
  try {
    win.show();
    void win.webContents.executeJavaScript(
      `document.open(); document.write(${JSON.stringify(SHUTDOWN_SCREEN_HTML)}); document.close();`,
      true,
    ).catch(() => undefined);
  } catch {
    // Ignore renderer teardown races during quit.
  }
}

async function disposeRuntimeBeforeQuit() {
  if (runtimeDisposedForQuit || runtimeDisposeInProgress) return;
  runtimeDisposeInProgress = true;
  try {
    await runtimeManager.dispose().catch(() => undefined);
    runtimeDisposedForQuit = true;
  } finally {
    runtimeDisposeInProgress = false;
  }
}

const keepAwake = createKeepAwake({ powerSaveBlocker });
/** Windows already watched so their keep-awake request ends when they close. */
const keepAwakeSenders = new Set();

let prepareUpdaterForQuit = async (_canArm = () => true) => {};

const quitSequencer = createQuitSequencer({
  stop: async () => {
    // No secret outlives the app, nor the wait for the rest to shut down.
    browserSecrets.clear();
    keepAwake.releaseAll();
    showShutdownScreen();
    await Promise.all([
      prepareUpdaterForQuit(() => quitSequencer.phase() === "stopping").catch((error) => {
        console.warn("[updater] prepareForQuit failed", error);
      }).then(() => disposeRuntimeBeforeQuit()),
      uiControlServer.stop(),
      computerControl.reset(true),
    ]);
  },
  quit: () => {
    scheduleBlankSlateProfileCleanup();
    app.quit();
  },
  exit: () => app.exit(0),
});
const quitInProgress = () => quitSequencer.phase() !== "idle";

function assertJidaiServerReady(info) {
  if (!info?.running) {
    throw new Error("Jidai server did not stay running after startup.");
  }
  if (!info.baseUrl) {
    throw new Error("Jidai server did not report a base URL after startup.");
  }
  if (!info.ownerToken && !info.clientToken) {
    throw new Error("Jidai server did not report an access token after startup.");
  }
  return info;
}

async function bootRuntimeForSelectedWorkspace(attempt) {
  if (typeof process.env.JIDAI_EVAL_FATAL_DESKTOP_BOOTSTRAP_FAILURE === "string") {
    throw new Error(process.env.JIDAI_EVAL_FATAL_DESKTOP_BOOTSTRAP_FAILURE);
  }
  const list = await workspaceStore.readWorkspaceState();
  const selectedId = list.selectedId || list.activeId || list.workspaces[0]?.id || "";
  const workspace = selectedId
    ? list.workspaces.find((entry) => entry?.id === selectedId)
    : list.workspaces[0];
  const workspaceRoot = String(workspace?.path ?? "").trim();
  if (!workspaceRoot) {
    return { ok: true, skipped: true, reason: "no-local-workspace" };
  }

  const workspacePaths = [];
  for (const entry of list.workspaces) {
    const workspacePath = String(entry?.path ?? "").trim();
    if (workspacePath && !workspacePaths.includes(workspacePath)) workspacePaths.push(workspacePath);
  }
  if (!workspacePaths.includes(workspaceRoot)) workspacePaths.unshift(workspaceRoot);

  attempt.failureReason = "engine_start_failed";
  let bootWorkspace = workspace;
  let bootWorkspaceRoot = workspaceRoot;
  let engine;
  try {
    engine = await runtimeManager.engineStart(workspaceRoot, {
      runtime: "direct",
      workspacePaths,
    });
  } catch (error) {
    // A slow engine is not evidence that the selected workspace is broken.
    // Don't spend another startup budget or silently switch the user's folder.
    if (error?.code === "ENGINE_START_TIMEOUT") throw error;
    const fallback = list.workspaces.find((entry) => {
      const candidatePath = String(entry?.path ?? "").trim();
      return candidatePath && candidatePath !== workspaceRoot;
    });
    const fallbackRoot = String(fallback?.path ?? "").trim();
    if (!fallback || !fallbackRoot) throw error;
    console.warn("[runtime] selected workspace failed during boot; trying fallback workspace", {
      selectedWorkspaceId: workspace?.id ?? null,
      fallbackWorkspaceId: fallback.id ?? null,
      error: error instanceof Error ? error.message : String(error),
    });
    const fallbackWorkspacePaths = [
      fallbackRoot,
      ...workspacePaths.filter((entry) => entry !== fallbackRoot && entry !== workspaceRoot),
    ];
    engine = await runtimeManager.engineStart(fallbackRoot, {
      runtime: "direct",
      workspacePaths: fallbackWorkspacePaths,
    });
    bootWorkspace = fallback;
    bootWorkspaceRoot = fallbackRoot;
    await workspaceStore.writeWorkspaceState({
      ...list,
      selectedId: String(fallback.id ?? ""),
      watchedId: String(fallback.id ?? ""),
    }).catch(() => undefined);
  }
  attempt.failureReason = "server_start_failed";
  const jidaiServer = assertJidaiServerReady(await runtimeManager.jidaiServerInfo());
  return { ok: true, skipped: false, engine, jidaiServer, workspaceId: bootWorkspace.id ?? null };
}

function startRuntimeBootstrap() {
  const attempt = { failureReason: "workspace_bootstrap_failed" };
  runtimeBootstrapPromise = withStartupPhase("runtime.start", () => bootRuntimeForSelectedWorkspace(attempt)).catch(async (error) => {
    return {
      failureReason: attempt.failureReason,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  });
  void runtimeBootstrapPromise.then((result) => {
    // Cosmetic Shell work never precedes the initial runtime readiness attempt.
    if (result?.ok !== false) resolveShortcutRuntimeReady();
  });
  return runtimeBootstrapPromise;
}

function ensureRuntimeBootstrap() {
  const attempt = runtimeBootstrapPromise ?? startRuntimeBootstrap();
  return attempt.then((result) => {
    // A failed boot is reported once. The next request, such as Reload on the
    // error screen, starts a fresh attempt instead of replaying this failure.
    if (result?.ok === false && runtimeBootstrapPromise === attempt) {
      runtimeBootstrapPromise = null;
    }
    return result;
  });
}

function resolveEngineConfigPath(scope, projectDir) {
  if (scope === "project") {
    if (!String(projectDir ?? "").trim()) {
      throw new Error("projectDir is required");
    }
    return workspaceEngineConfigCandidates(projectDir);
  } else if (scope === "global") {
    const root = globalEngineRoot();
    return [path.join(root, "jidai-code.jsonc"), path.join(root, "jidai-code.json")];
  } else {
    throw new Error("scope must be 'project' or 'global'");
  }
}

async function selectEngineConfigPath(candidates) {
  for (const candidate of candidates) {
    if (await pathExists(candidate)) return candidate;
  }
  return candidates[0];
}

async function readEngineConfig(scope, projectDir) {
  const chosenPath = await selectEngineConfigPath(resolveEngineConfigPath(scope, projectDir));
  const exists = await pathExists(chosenPath);
  return {
    path: chosenPath,
    exists,
    content: exists ? await readFile(chosenPath, "utf8") : null,
  };
}

async function writeEngineConfig(scope, projectDir, content) {
  const targetPath = await selectEngineConfigPath(resolveEngineConfigPath(scope, projectDir));
  await mkdir(path.dirname(targetPath), { recursive: true });
  await writeFile(targetPath, content, "utf8");
  return execResult(true, `Wrote ${targetPath}`);
}

async function collectProjectSkillRoots(projectDir) {
  const roots = [];
  let current = path.resolve(projectDir);

  while (true) {
    for (const folder of ENGINE_FOLDERS) {
      for (const name of ["skills", "skill"]) {
        const at = path.join(current, folder, name);
        if (await isDirectory(at)) roots.push(at);
      }
    }

    if (await pathExists(path.join(current, ".git"))) {
      break;
    }

    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }

  return roots;
}

async function collectGlobalSkillRoots() {
  const roots = [];
  const candidates = [
    path.join(globalEngineRoot(), "skills"),
    path.join(os.homedir(), ".agents", "skills"),
    path.join(os.homedir(), ".agent", "skills"),
  ];

  for (const candidate of candidates) {
    if (await isDirectory(candidate)) {
      roots.push(candidate);
    }
  }

  return roots;
}

async function collectSkillRoots(projectDir) {
  const roots = [...(await collectProjectSkillRoots(projectDir)), ...(await collectGlobalSkillRoots())];
  return roots.filter((value, index) => roots.indexOf(value) === index);
}

async function findSkillDirsInRoot(root) {
  const found = [];
  if (!(await isDirectory(root))) return found;

  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const direct = path.join(root, entry.name);
    if (await pathExists(path.join(direct, "SKILL.md"))) {
      found.push(direct);
      continue;
    }

    const nestedEntries = await readdir(direct, { withFileTypes: true }).catch(() => []);
    for (const nested of nestedEntries) {
      if (!nested.isDirectory()) continue;
      const nestedDir = path.join(direct, nested.name);
      if (await pathExists(path.join(nestedDir, "SKILL.md"))) {
        found.push(nestedDir);
      }
    }
  }

  return found;
}

function extractFrontmatterValue(raw, keys) {
  const match = raw.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return null;
  for (const line of match[1].split(/\r?\n/)) {
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    if (!keys.includes(key)) continue;
    const value = line.slice(separator + 1).trim().replace(/^['"]|['"]$/g, "");
    if (value) return value;
  }
  return null;
}

function extractTrigger(raw) {
  return extractFrontmatterValue(raw, ["trigger", "when"]);
}

function extractDescription(raw) {
  let inFrontmatter = false;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed === "---") {
      inFrontmatter = !inFrontmatter;
      continue;
    }
    if (inFrontmatter || trimmed.startsWith("#")) continue;
    const cleaned = trimmed.replace(/`/g, "");
    return cleaned.length > 180 ? `${cleaned.slice(0, 180)}...` : cleaned;
  }
  return null;
}

async function listLocalSkills(projectDir) {
  if (!String(projectDir ?? "").trim()) {
    throw new Error("projectDir is required");
  }

  const seen = new Set();
  const out = [];
  for (const root of await collectSkillRoots(projectDir)) {
    for (const skillDir of await findSkillDirsInRoot(root)) {
      const name = path.basename(skillDir);
      if (seen.has(name)) continue;
      seen.add(name);
      let raw = "";
      try {
        raw = await readFile(path.join(skillDir, "SKILL.md"), "utf8");
      } catch {
        raw = "";
      }
      out.push({
        name,
        path: skillDir,
        description: extractDescription(raw) ?? undefined,
        trigger: extractTrigger(raw) ?? undefined,
      });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

async function findSkillFile(projectDir, name) {
  const safeName = validateSkillName(name);
  for (const root of await collectSkillRoots(projectDir)) {
    const direct = path.join(root, safeName, "SKILL.md");
    if (await pathExists(direct)) return direct;

    const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const nested = path.join(root, entry.name, safeName, "SKILL.md");
      if (await pathExists(nested)) return nested;
    }
  }
  return null;
}

async function ensureProjectSkillRoot(projectDir) {
  if (!String(projectDir ?? "").trim()) {
    throw new Error("projectDir is required");
  }
  const engineRoot = path.join(projectDir, ".jidai-code");
  const legacy = path.join(engineRoot, "skill");
  const modern = path.join(engineRoot, "skills");
  if ((await isDirectory(legacy)) && !(await pathExists(modern))) {
    await rename(legacy, modern);
  }
  await mkdir(modern, { recursive: true });
  return modern;
}

function activeWindowFromEvent(event) {
  return BrowserWindow.fromWebContents(event.sender) ?? mainWindow ?? undefined;
}

function macosVibrancyForCurrentTheme() {
  return nativeTheme.shouldUseDarkColors ? "under-window" : "sidebar";
}

function applyNativeTheme(mode) {
  nativeTheme.themeSource = mode;

  if (process.platform !== "darwin") {
    return true;
  }

  mainWindow?.setVibrancy(macosVibrancyForCurrentTheme());
  mainWindow?.setBackgroundColor("#00000001");

  return true;
}

// Desktop IPC command registry. Every command invokable from the renderer's
// desktopBridge Proxy (apps/app/src/app/lib/desktop.ts) has exactly one
// entry here; handlers receive the ipcMain event followed by the renderer
// arguments. The @type below asserts this registry against the shared
// DesktopCommandMap contract (packages/types/src/desktop-ipc.ts): a missing,
// extra, or renamed command fails `pnpm --filter @jidai/desktop
// typecheck:electron`.
/** @typedef {import("@jidai/types/desktop-ipc").DesktopCommandHandlers<import("electron").IpcMainInvokeEvent>} DesktopCommandHandlers */
/** @type {DesktopCommandHandlers} */
const desktopCommandHandlers = {
  "__startNativeDictation": async (event, requestId) => startNativeDictation.start(event, mainWindow, requestId),
  "__cancelNativeDictationStart": async (event, requestId) => startNativeDictation.cancel(event, requestId),
  "__speechDictationMode": async (event) => speechDictation.mode(),
  "__startSpeechDictation": async (event, requestId, language) => speechDictation.start(event, mainWindow, requestId, language),
  "__stopSpeechDictation": async (event, requestId) => speechDictation.stop(event, requestId),
  "__abortSpeechDictation": async (event, requestId) => speechDictation.abort(event, requestId),
  "workspaceBootstrap": async (event, ...args) => {
      return workspaceStore.bootstrapWorkspaces();
  },
  "workspaceSetSelected": async (event, ...args) => {
      return workspaceStore.setSelectedWorkspace(typeof args[0] === "string" ? args[0] : "");
  },
  "workspaceSetRuntimeActive": async (event, ...args) => {
      return workspaceStore.setRuntimeActiveWorkspace(typeof args[0] === "string" && args[0].trim() ? args[0] : null);
  },
  "workspaceCreate": async (event, ...args) => {
      return workspaceStore.createWorkspace(args[0] ?? {});
  },
  "workspaceForget": async (event, ...args) => {
      return workspaceStore.forgetWorkspace(String(args[0] ?? "").trim());
  },
  "engineStart": async (event, ...args) => {
      const projectDir = String(args[0] ?? "").trim();
      const options = args[1] ?? {};
      return runtimeManager.engineStart(projectDir, options);
  },
  "runtimeBootstrap": async (event, ...args) => {
      return ensureRuntimeBootstrap();
  },
  "runtimeStatus": async (event, ...args) => {
      return { ...await runtimeManager.runtimeStatus(), desktopStartupLog: desktopStartupLog.read() };
  },
  "engineStop": async (event, ...args) => {
      return runtimeManager.engineStop();
  },
  "engineRestart": async (event, ...args) => {
      return runtimeManager.engineRestart(args[0] ?? {});
  },
  "engineInfo": async (event, ...args) => {
      return runtimeManager.engineInfo();
  },
  "appBuildInfo": async (event, ...args) => {
      return {
        version: app.getVersion(),
        gitSha: process.env.JIDAI_GIT_SHA ?? null,
        buildEpoch: app.isPackaged ? packagedBuildEpoch : process.env.JIDAI_BUILD_EPOCH ?? null,
        jidaiDevMode: process.env.JIDAI_DEV_MODE === "1",
      };
  },
  "desktopNotificationShow": async (event, ...args) => {
      return showDesktopNotification(args[0] ?? {});
  },
  "desktopSetKeepAwake": async (event, ...args) => {
      const sender = event.sender;
      if (args[0] === true && !keepAwakeSenders.has(sender.id)) {
        keepAwakeSenders.add(sender.id);
        sender.once("destroyed", () => {
          keepAwakeSenders.delete(sender.id);
          keepAwake.forget(sender.id);
        });
      }
      return keepAwake.set(sender.id, args[0] === true);
  },
  "desktopIntegrationStatus": async (event, ...args) => {
      return linuxDesktopIntegration.getStatus();
  },
  "desktopIntegrationInstall": async (event, ...args) => {
      if (BLANK_SLATE_LAUNCH.enabled) throw new Error("Desktop integration is disabled for test profiles.");
      return linuxDesktopIntegration.install(args[0] ?? {});
  },
  "desktopIntegrationRemove": async (event, ...args) => {
      if (BLANK_SLATE_LAUNCH.enabled) throw new Error("Desktop integration is disabled for test profiles.");
      return linuxDesktopIntegration.remove();
  },
  "computerSnapshot": async (event, sessionId) => {
      assertComputerSender(event);
      return computerControl.snapshot({ sessionId: String(sessionId ?? "") });
  },
  "computerCrew": async (event, sessionId, thumbnails) => {
      assertComputerSender(event);
      return computerControl.crew({ sessionId: String(sessionId ?? ""), thumbnails: thumbnails === true });
  },
  "computerStatus": async (event) => {
      assertComputerSender(event);
      return computerControl.status();
  },
  "computerPresentation": async (event, sessionId, visible) => {
      assertComputerSender(event);
      return computerControl.presentation({ sessionId: String(sessionId ?? ""), visible: visible === true });
  },
  "computerInteract": async (event, input) => {
      assertComputerSender(event);
      return computerControl.interact({
        sessionId: String(input?.sessionId ?? ""),
        id: String(input?.id ?? ""),
        action: input?.action,
        ...(input?.windowId !== undefined ? { windowId: input.windowId } : {}),
      });
  },
  "computerSetup": async (event, permission) => {
      assertComputerSender(event);
      return computerControl.setup({ permission });
  },
  "computerDismissSetup": async (event, setupId) => {
      assertComputerSender(event);
      await computerControl.dismissSetup({ setupId });
  },
  "computerChoose": async (event, targetId) => {
      assertComputerSender(event);
      return computerControl.chooseComputer({ targetId: String(targetId ?? "") });
  },
  "computerHalt": async (event, sessionId) => {
      assertComputerSender(event);
      return computerControl.halt({ sessionId: String(sessionId ?? "") });
  },
  "computerAnswerRequest": async (event, input) => {
      assertComputerSender(event);
      // A value the person pasted into the card: from this line on it is replaced in everything bound for the
      // agent, before anything else is done with it. One that cannot be told apart from ordinary text is refused.
      const values = Array.isArray(input?.values) ? input.values.map((value) => typeof value === "string" ? value : null) : undefined;
      if (values?.some((value) => value !== null && !browserSecrets.remember(value))) throw new Error("A pasted value must be 4 to 4096 characters long.");
      return computerControl.answerRequest({ sessionId: String(input?.sessionId ?? ""), answer: input?.answer, ...(typeof input?.id === "string" ? { id: input.id } : {}),
        ...(values ? { values } : {}), ...(Array.isArray(input?.keep) ? { keep: input.keep.map((kept) => kept === true) } : {}),
        ...(Array.isArray(input?.remember) ? { remember: input.remember.map((remembered) => remembered === true) } : {}) });
  },
  "computerOpenSavedFile": async (event, input) => {
      assertComputerSender(event);
      // A path from the chat: only a file this chat's computer use saved here launches, and
      // only while it is still a regular file, not a link. Anything else is at most shown in its folder.
      const target = String(input?.path ?? "");
      const sessionId = String(input?.sessionId ?? "");
      const file = await resolveChatFilePath(target);
      if (!file) return { ok: true, action: "unavailable" };
      // Also a file in the chat's own output folder, however the chat made it.
      const launch = input?.reveal !== true && ((computerControl.savedFile({ sessionId, path: target }) && lstatSync(target).isFile())
        || await opensFromChatOutput(chatOutputFolder(app.getPath("downloads"), computerControl.chatOf({ sessionId })), target));
      if (!launch) { shell.showItemInFolder(file); return { ok: true, action: "revealed" }; }
      const error = await shell.openPath(target);
      return error?.trim() ? { ok: false, error } : { ok: true, action: "opened" };
  },
  "computerChatFiles": async (event, input) => {
      assertComputerSender(event);
      // A subagent saves in the folder of the chat that started it.
      const folder = chatOutputFolder(app.getPath("downloads"), computerControl.chatOf({ sessionId: String(input?.sessionId ?? "") }));
      return { files: folder ? await listChatOutputFiles(folder) : [] };
  },
  "computerChatImage": async (event, input) => {
      assertComputerSender(event);
      // An image the chat shows in its reply: only one saved in this chat's own output folder.
      const folder = chatOutputFolder(app.getPath("downloads"), computerControl.chatOf({ sessionId: String(input?.sessionId ?? "") }));
      return readChatOutputImage(folder, String(input?.path ?? ""), { home: app.getPath("home") });
  },
  "computerListFileGrants": async (event) => {
      assertComputerSender(event);
      return browserUploadPermissions.list();
  },
  "computerListPrivateValues": async (event) => {
      assertComputerSender(event);
      return privateValues.list();
  },
  "computerPrivateValueChat": async (event, sessionId) => {
      assertComputerSender(event);
      return privateValues.chat(String(sessionId));
  },
  "computerSetPrivateValueHandsOff": async (event, sessionId, on) => {
      assertComputerSender(event);
      return privateValues.setHandsOff(String(sessionId), on === true);
  },
  "computerPrivateValueReceiptAction": async (event, sessionId, receiptId, action) => {
      assertComputerSender(event);
      if (typeof action !== "string") return { ok: false };
      return privateValues.receiptAction(String(sessionId), String(receiptId), action);
  },
  "computerStopPrivateValueKey": async (event, sessionId, keyId) => {
      assertComputerSender(event);
      return privateValues.stopKey(String(sessionId), String(keyId));
  },
  "computerSetPrivateValueAsk": async (event, dial) => {
      assertComputerSender(event);
      if (typeof dial !== "string") return { ok: false };
      return privateValues.setAsk(dial);
  },
  "computerSetPrivateValueSwitch": async (event, name, enabled) => {
      assertComputerSender(event);
      return privateValues.setSwitch(name, enabled);
  },
  "computerRemovePrivateValue": async (event, kind, id) => {
      assertComputerSender(event);
      return privateValues.remove(kind, id);
  },
  "computerRemoveFileGrant": async (event, id) => {
      assertComputerSender(event);
      if (typeof id !== "string" || !id) throw new Error("Choose a remembered file sharing permission to remove.");
      return browserUploadPermissions.remove(id);
  },
  "computerSetRemoteEnabled": async (event, enabled) => {
      assertComputerSender(event);
      return computerControl.setRemoteEnabled(enabled === true);
  },
  "computerRecordableOverlay": async (event) => {
      assertComputerSender(event);
      return computerRecordableOverlay;
  },
  "computerSetRecordableOverlay": async (event, enabled) => {
      assertComputerSender(event);
      computerRecordableOverlay = enabled === true;
      return computerRecordableOverlay;
  },
  // Compatibility for older renderers; background delivery is always available.
  "computerSetBackgroundEnabled": async (event) => {
      assertComputerSender(event);
      return true;
  },
  "computerResetPermission": async (event, permission) => {
      assertComputerSender(event);
      if (permission !== "accessibility" && permission !== "screenRecording") throw new Error("Choose Accessibility or Screen Recording.");
      // Clear only Jidai's own stale entry, then ask macOS again with a fresh guide.
      await resetPermissionEntry(await readComputerPermissionEntry(), permission);
      await computerControl.dismissSetup({});
      return computerControl.setup({ permission });
  },
  "computerEndTurn": async (event, sessionId) => {
      assertComputerSender(event);
      return computerControl.endTurn({ sessionId: String(sessionId ?? "") });
  },
  // Browser secrets. Only the main Jidai window may enter, list or remove one. These handlers
  // never throw anything built from their arguments and never log: an error thrown here would
  // reach the console and error reports with its message.
  "browserSecretsSetEnabled": async (event, enabled) => {
      assertBrowserSecretsSender(event);
      return setBrowserSecretsEnabled(enabled === true);
  },
  "browserSecretsList": async (event, sessionId) => {
      assertBrowserSecretsSender(event);
      return browserSecretsEnabled && typeof sessionId === "string" && await setBrowserSecretsEnabled(true) ? browserSecrets.list(sessionId) : [];
  },
  "browserSecretsAdd": async (event, input) => {
      assertBrowserSecretsSender(event);
      if (!browserSecretsEnabled || !await setBrowserSecretsEnabled(true)) return { ok: false, error: "Secrets for the built-in browser are not available yet. Try again in a moment." };
      try {
        const { sessionId, label, kind, origins, value } = input && typeof input === "object" ? input : {};
        return { ok: true, secret: browserSecrets.add({ sessionId, label, kind, origins, value }) };
      } catch (error) {
        // The store's own messages never repeat what was typed; anything else is not passed on.
        return { ok: false, error: error instanceof BrowserSecretError ? error.message : "The secret could not be saved. Check each field and try again." };
      }
  },
  "browserSecretsRemove": async (event, input) => {
      assertBrowserSecretsSender(event);
      return typeof input?.sessionId === "string" && typeof input?.secretRef === "string" && browserSecrets.remove(input.sessionId, input.secretRef);
  },
  "getDesktopBootstrapConfig": async (event, ...args) => {
      return workspaceStore.getDesktopBootstrapConfig();
  },
  "debugDesktopBootstrapConfig": async (event, ...args) => {
      return workspaceStore.debugDesktopBootstrapConfig();
  },
  "nukeJidaiAndEngineConfigPreview": async (event, ...args) => {
      return buildNukeManifest({
        env: process.env,
        homedir: os.homedir(),
        platform: process.platform,
        preserveBootstrap: args[0]?.preserveBootstrap !== false,
        userDataPath: app.getPath("userData"),
        workspacePaths: await workspaceStore.listLocalWorkspacePaths(),
      });
  },
  "nukeJidaiAndEngineConfigAndExit": async (event, ...args) => {
      desktopAnalytics?.configure(null, "");
      return executeNukeFreshStart({
        app,
        session,
        runtimeManager,
        uiControlServer,
        removeWindowsBrandShortcut,
      }, {
        preserveBootstrap: args[0]?.preserveBootstrap !== false,
        input: {
          env: process.env,
          homedir: os.homedir(),
          platform: process.platform,
          userDataPath: app.getPath("userData"),
          workspacePaths: await workspaceStore.listLocalWorkspacePaths(),
        },
      });
  },
  "jidaiServerInfo": async (event, ...args) => {
      return runtimeManager.jidaiServerInfo();
  },
  "jidaiServerRestart": async (event, ...args) => {
      return runtimeManager.jidaiServerRestart(args[0] ?? {});
  },
  "pickDirectory": async (event, ...args) => {
      const options = args[0] ?? {};
      /** @type {import("electron").OpenDialogOptions["properties"]} */
      const properties = options.multiple
        ? ["openDirectory", "createDirectory", "multiSelections"]
        : ["openDirectory", "createDirectory"];
      const result = await dialog.showOpenDialog(activeWindowFromEvent(event), {
        title: options.title,
        defaultPath: options.defaultPath,
        properties,
      });
      if (result.canceled) return null;
      return options.multiple ? result.filePaths : (result.filePaths[0] ?? null);
  },
  "pickFile": async (event, ...args) => {
      const options = args[0] ?? {};
      /** @type {import("electron").OpenDialogOptions["properties"]} */
      const properties = options.multiple ? ["openFile", "multiSelections"] : ["openFile"];
      const result = await dialog.showOpenDialog(activeWindowFromEvent(event), {
        title: options.title,
        defaultPath: options.defaultPath,
        filters: options.filters,
        properties,
      });
      if (result.canceled) return null;
      return options.multiple ? result.filePaths : (result.filePaths[0] ?? null);
  },
  "importSkill": async (event, ...args) => {
      const projectDir = String(args[0] ?? "").trim();
      const sourceDir = String(args[1] ?? "").trim();
      const overwrite = args[2]?.overwrite === true;
      if (!projectDir || !sourceDir) {
        throw new Error("projectDir and sourceDir are required");
      }
      const skillRoot = await ensureProjectSkillRoot(projectDir);
      const name = validateSkillName(path.basename(sourceDir));
      const destination = path.join(skillRoot, name);
      if (await pathExists(destination)) {
        if (!overwrite) {
          return execResult(false, "", `Skill already exists at ${destination}`);
        }
        await rm(destination, { recursive: true, force: true });
      }
      await cp(sourceDir, destination, { recursive: true });
      return execResult(true, `Imported skill to ${destination}`);
  },
  "installSkillTemplate": async (event, ...args) => {
      const projectDir = String(args[0] ?? "").trim();
      const name = validateSkillName(args[1]);
      const content = String(args[2] ?? "");
      const overwrite = args[3]?.overwrite === true;
      const skillRoot = await ensureProjectSkillRoot(projectDir);
      const destination = path.join(skillRoot, name);
      if (await pathExists(destination)) {
        if (!overwrite) {
          return execResult(false, "", `Skill already exists at ${destination}`);
        }
        await rm(destination, { recursive: true, force: true });
      }
      await mkdir(destination, { recursive: true });
      await writeFile(path.join(destination, "SKILL.md"), content, "utf8");
      return execResult(true, `Installed skill to ${destination}`);
  },
  "listLocalSkills": async (event, ...args) => {
      return listLocalSkills(String(args[0] ?? "").trim());
  },
  "readLocalSkill": async (event, ...args) => {
      const projectDir = String(args[0] ?? "").trim();
      const skillPath = await findSkillFile(projectDir, args[1]);
      if (!skillPath) {
        throw new Error("Skill not found");
      }
      return { path: skillPath, content: await readFile(skillPath, "utf8") };
  },
  "writeLocalSkill": async (event, ...args) => {
      const projectDir = String(args[0] ?? "").trim();
      const skillPath = await findSkillFile(projectDir, args[1]);
      if (!skillPath) {
        return execResult(false, "", "Skill not found");
      }
      const content = String(args[2] ?? "");
      const next = content.endsWith("\n") ? content : `${content}\n`;
      await writeFile(skillPath, next, "utf8");
      return execResult(true, `Saved skill ${path.basename(path.dirname(skillPath))}`);
  },
  "uninstallSkill": async (event, ...args) => {
      const projectDir = String(args[0] ?? "").trim();
      const skillPath = await findSkillFile(projectDir, args[1]);
      if (!skillPath) {
        return execResult(false, "", "Skill not found");
      }
      await rm(path.dirname(skillPath), { recursive: true, force: true });
      return execResult(true, `Removed skill ${args[1]}`);
  },
  "updaterEnvironment": async (event, ...args) => {
      const executablePath = app.isPackaged ? app.getPath("exe") : process.execPath;
      const policy = await readDesktopUpdatePolicy();
      return {
        ...policy,
        supported: !policy.managed && !policy.pending,
        reason: policy.managed ? MANAGED_UPDATES_MESSAGE : policy.pending ? UPDATE_POLICY_PENDING_MESSAGE : null,
        executablePath,
        appBundlePath:
          process.platform === "darwin"
            ? path.resolve(executablePath, "../../..")
            : path.dirname(executablePath),
      };
  },
  "readEngineConfig": async (event, ...args) => {
      return readEngineConfig(String(args[0] ?? "").trim(), String(args[1] ?? "").trim());
  },
  "writeEngineConfig": async (event, ...args) => {
      return writeEngineConfig(
        String(args[0] ?? "").trim(),
        String(args[1] ?? "").trim(),
        String(args[2] ?? ""),
      );
  },
  "resetJidaiState": async (event, ...args) => {
      return workspaceStore.resetJidaiState();
  },
  "__resolveChatFilePath": async (event, ...args) => {
      return resolveChatFilePath(args[0]);
  },
  "__openPath": async (event, ...args) => {
      const target = String(args[0] ?? "").trim();
      if (!target) return "Path is required.";
      if (await runsWhenOpened(target)) {
        shell.showItemInFolder(target);
        return "";
      }
      return shell.openPath(target);
  },
  "__openWorkspaceFile": async (event, ...args) => {
      // Chat links are renderer-derived text. Resolve them on disk here so only a real
      // file inside the real workspace launches; anything else is revealed, never run.
      const workspaceRoot = String(args[0] ?? "").trim();
      const target = String(args[1] ?? "").trim();
      return openChatWorkspaceFile(workspaceRoot, target, {
        reveal: args[2]?.reveal === true,
        openPath: (file) => shell.openPath(file),
        revealPath: (file) => shell.showItemInFolder(file),
      });
  },
  "__revealItemInDir": async (event, ...args) => {
      const target = String(args[0] ?? "").trim();
      if (!target) return "Path is required.";
      if (existsSync(target)) {
        shell.showItemInFolder(target);
        return undefined;
      }
      // The exact file may not exist yet (or path is slightly off); fall back to
      // opening the containing directory so the user still lands in the right place.
      const parent = path.dirname(target);
      if (parent && parent !== target && existsSync(parent)) {
        const error = await shell.openPath(parent);
        return error && error.trim() ? error : undefined;
      }
      return `Could not find "${target}" on disk.`;
  },
  "__applyBrandAppName": async (event, ...args) => {
    currentDisplayAppName = applyBrandAppName(
      BLANK_SLATE_LAUNCH.enabled ? null : args[0],
      {
      fallbackName: APP_NAME,
      platform: process.platform,
      updateElectronAppName: process.platform === "darwin",
      runtimeProcess: process,
      app,
      applicationMenu,
      window: mainWindow,
      },
    );
    if (process.platform === "win32" && !BLANK_SLATE_LAUNCH.enabled) {
      registerWindowsDisplayShortcut();
    }
    return { ok: true, appName: currentDisplayAppName };
  },
  "__applyBrandIcon": async (event, ...args) => {
      if (BLANK_SLATE_LAUNCH.enabled) return { ok: true };
      const value = args[0] === null ? null : String(args[0] ?? "");
      return applyBrandIconUrl(value);
  },
  "__getBrandIconState": async (event, ...args) => {
      return getBrandIconState();
  },
  "__getApplicationsForFile": async (event, ...args) => {
      const target = String(args[0] ?? "").trim();
      if (!target) return [];
      const canonicalTarget = await realpath(target).catch(() => null);
      if (!canonicalTarget) return [];
      const discovered = await discoverOpenWithApplications(canonicalTarget);
      const isMac = process.platform === "darwin";
      const macIcons = isMac ? await resolveMacAppIcons(discovered.map(({ appPath }) => appPath)).catch(() => null) : null;
      const results = [];
      for (const { name, appPath } of discovered) {
        let icon = macIcons?.get(appPath) ?? null;
        if (!isMac) {
          try {
            const img = await app.getFileIcon(appPath, { size: "small" });
            icon = img.isEmpty() ? null : img.toDataURL();
          } catch {}
        }
        results.push({ name, appPath, icon });
      }

      openWithApplications.remember(event.sender.id, canonicalTarget, results.map((application) => application.appPath));
      return results;
  },
  "__openWithApp": async (event, ...args) => {
      const requested = String(args[0] ?? "").trim();
      const appPath = String(args[1] ?? "").trim();
      const workspaceRoot = String(args[2] ?? "").trim();
      if (!requested || !appPath) return "Target and app path are required.";
      const decision = await resolveWorkspaceFileLaunch(workspaceRoot, requested);
      if (decision.ok === false) return decision.error;
      const target = decision.path;
      if (!openWithApplications.allows(event.sender.id, target, appPath)) {
        return "Choose an installed application from the file menu.";
      }
      const command = installedApplicationCommand(process.platform, appPath, target);
      if (!command) return "This installed application cannot open files here.";
      try {
        // Both the command and installed app identifier are main-process
        // choices. Never spawn a renderer-supplied executable or use a shell.
        await new Promise((resolve, reject) => {
          execFile(command.command, command.args, (error) => error ? reject(error) : resolve(undefined));
        });
      } catch {
        return "This application could not open the file.";
      }
  },
  "__fetch": async (event, ...args) => {
      const url = String(args[0] ?? "").trim();
      const init = args[1] ?? {};
      if (!url) throw new Error("URL is required.");
      /** @type {RequestInit} */
      const requestInit = {
        method: typeof init.method === "string" ? init.method : undefined,
        headers: init.headers && typeof init.headers === "object" ? init.headers : undefined,
        body: typeof init.body === "string" || init.body instanceof Uint8Array ? init.body : undefined,
        credentials: "omit",
        cache: "no-store",
        ...(init.redirect === "error" ? { redirect: "error" } : {}),
      };
      if (init.agentContextDiagnostics && typeof init.agentContextDiagnostics === "object") {
        return fetchAgentContextDiagnosticsResponse(
          electronNet.fetch,
          url,
          requestInit,
          init.agentContextDiagnostics.deadlineAtMs,
        );
      }
      const timeoutMs = Number(init.timeoutMs);
      const fetchResponse = async (callerSignal) => {
        const deadline = Number.isFinite(timeoutMs) && timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : undefined;
        const signal = callerSignal && deadline ? AbortSignal.any([callerSignal, deadline]) : callerSignal ?? deadline;
        const response = await fetchFiniteDesktopHttp(url, { ...requestInit, signal }, electronNet.fetch);
        return {
          status: response.status,
          statusText: response.statusText,
          headers: Array.from(response.headers.entries()),
          // IPC structured-clones typed arrays; leave decoding to the renderer's Response.
          body: response.body === null ? null : new Uint8Array(await response.arrayBuffer()),
        };
      };
      const method = (requestInit.method ?? "GET").toUpperCase();
      const cancellable = ["GET", "PATCH"].includes(method) || init.cancellable === true;
      return cancellable && init.transferId
        ? desktopTransfers.run(event, init.transferId, fetchResponse)
        : fetchResponse(undefined);
  },
  "__cancelTransfer": async (event, ...args) => {
      return desktopTransfers.cancel(event, args[0]);
  },
  "__homeDir": async (event, ...args) => {
      return os.homedir();
  },
  "__joinPath": async (event, ...args) => {
      return path.join(...args.map((value) => String(value ?? "")));
  },
  "getOpenAtLogin": async () => openAtLogin(),
  "setOpenAtLogin": async (_event, on) => {
    if (typeof on !== "boolean") throw new Error("Say whether it is to open at login.");
    // From the source it would be Electron itself that opens, without this app in it.
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: on });
    return openAtLogin();
  },
  "__setZoomFactor": async (event, ...args) => {
      const factor = Number(args[0]);
      const window = activeWindowFromEvent(event);
      if (!window || !Number.isFinite(factor) || factor <= 0) {
        return false;
      }
      window.webContents.setZoomFactor(factor);
      window.webContents.send("jidai:browser:bounds-invalidated");
      return true;
  },
  "__setNativeTheme": async (event, ...args) => {
      return applyNativeTheme(String(args[0]));
  },
  "__showContextMenu": async (event, ...args) => {
      return nativeContextMenus.showFromRenderer(event, args[0]);
  },
  "__cancelContextMenu": async (event, ...args) => {
      return nativeContextMenus.cancelFromRenderer(event, args[0]);
  },
  "__setApplicationMenuVisible": async (event, ...args) => {
      return applicationMenu.setVisible(args[0]);
  },
};

if (isDevMode) {
  desktopCommandHandlers.__evalRelaunch = async () => {
    // Chromium persists localStorage/leveldb lazily; force a flush so the
    // relaunched instance sees the same renderer storage (otherwise the app
    // can come back signed out and eval flows misread that as a regression).
    try {
      mainWindow?.webContents.session.flushStorageData();
      session.defaultSession.flushStorageData();
    } catch {
      // Best effort — never block the relaunch on a flush failure.
    }
    setTimeout(() => {
      app.relaunch();
      // Graceful quit (not app.exit) so before-quit teardown runs and managed
      // sidecars are stopped — a hard exit orphans them and they can hold
      // ports (e.g. the CDP debug port) the relaunched instance needs.
      app.quit();
    }, 150);
    return { ok: true };
  };
}

function desktopErrorMessageSegment(error, includeName = false) {
  try {
    if (error && (typeof error === "object" || typeof error === "function")) {
      const message = typeof error.message === "string" ? error.message.trim() : "";
      if (message) {
        const name = typeof error.name === "string" ? error.name.trim() : "";
        return includeName && name && name !== "Error" && !message.startsWith(`${name}:`)
          ? `${name}: ${message}`
          : message;
      }
    }
    return String(error);
  } catch {
    return "Unknown error";
  }
}

function desktopErrorCause(error) {
  try {
    return error && (typeof error === "object" || typeof error === "function") ? error.cause : undefined;
  } catch {
    return undefined;
  }
}

function desktopErrorMessageWithCauses(error) {
  try {
    const messages = [];
    const seenMessages = new Set();
    const seenErrors = new Set();
    let current = error;
    for (let depth = 0; current != null && depth < 8; depth += 1) {
      if (typeof current === "object" || typeof current === "function") {
        if (seenErrors.has(current)) break;
        seenErrors.add(current);
      }
      const message = desktopErrorMessageSegment(current, depth === 0).trim();
      if (message && !seenMessages.has(message)) {
        seenMessages.add(message);
        messages.push(message);
      }
      current = desktopErrorCause(current);
    }
    const combined = messages.join(": ") || "Unknown desktop command error";
    return combined.length > 2000 ? `${combined.slice(0, 1997)}...` : combined;
  } catch {
    return "Unknown desktop command error";
  }
}

function openAtLogin() {
  const possible = app.isPackaged && (process.platform === "darwin" || process.platform === "win32");
  return { possible, on: possible && app.getLoginItemSettings().openAtLogin === true };
}

async function handleDesktopInvoke(event, command, ...args) {
  const handler = desktopCommandHandlers[command];
  if (!handler) {
    throw new Error(`Electron desktop bridge method is not implemented yet: ${command}`);
  }
  try {
    return await handler(event, ...args);
  } catch (error) {
    // Electron only carries the message of an invoke rejection to the renderer.
    throw new Error(desktopErrorMessageWithCauses(error), { cause: error });
  }
}


async function createMainWindow() {
  return withStartupPhase("window.create", createMainWindowInner);
}

async function createMainWindowInner() {
  if (mainWindow) return mainWindow;

  const preloadPath = path.join(__dirname, "preload.mjs");
  const windowAppearanceOptions = {};
  if (process.platform === "darwin") {
    Object.assign(windowAppearanceOptions, {
      backgroundColor: "#00000001",
      titleBarStyle: "hiddenInset",
      trafficLightPosition: { x: 20, y: 18 },
      vibrancy: macosVibrancyForCurrentTheme(),
      visualEffectState: "active",
    });
  } else {
    Object.assign(windowAppearanceOptions, {
      titleBarStyle: "hidden",
      titleBarOverlay: { height: 40 },
    });
  }

  const bootSidecar = await readBrandIconSidecar();
  const bootSourceUrl = typeof bootSidecar?.sourceUrl === "string" ? bootSidecar.sourceUrl : null;
  const cachedBrandImage = bootSourceUrl ? resolveBrandIconImage() : null;
  const windowIconImage = cachedBrandImage ?? APP_ICON_IMAGE;
  if (process.platform === "win32" && cachedBrandImage && bootSourceUrl) {
    try {
      const taskbarIconPath = await ensureWindowsBrandIcon(cachedBrandImage);
      const taskbarAppId = windowsBrandAppUserModelId(APP_IDENTIFIER, bootSourceUrl);
      registerWindowsBrandShortcut(taskbarAppId, taskbarIconPath);
      app.setAppUserModelId(taskbarAppId);
    } catch (error) {
      console.warn("[brand-icon] failed to register cached Windows shortcut before window creation", error);
    }
  }
  if (process.platform === "darwin" && windowIconImage && !windowIconImage.isEmpty() && app.dock) {
    app.dock.setIcon(windowIconImage);
  }

  const windowState = createWindowStateStore({
    directory: app.getPath("userData"),
    screen,
    log: (message, error) => console.warn(message, error),
  });
  const restoredWindow = windowState.initialOptions({ width: 1180, height: 820 });

  mainWindow = new BrowserWindow({
    ...restoredWindow.options,
    title: currentDisplayAppName,
    show: false,
    ...(process.platform === "win32" ? { skipTaskbar: true } : {}),
    ...windowAppearanceOptions,
    ...(windowIconImage && !windowIconImage.isEmpty() ? { icon: windowIconImage } : {}),
    webPreferences: {
      // The renderer owns session dispatch + event streams; keep it running
      // while hidden/minimized so background tasks are not interrupted.
      backgroundThrottling: false,
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      // Lets frames.cjs run in every frame. The preload above leaves frames alone, and Node is in none of them.
      nodeIntegrationInSubFrames: true,
      // Enable Chromium's built-in PDF viewer so PDFs render inside the
      // artifact panel (<embed> pointed at a blob URL).
      plugins: true,
    },
  });
  desktopAnalytics?.advance("window_created");
  mainWindow.webContents.on("did-finish-load", () => desktopAnalytics?.advance("renderer_loaded"));
  if (cachedBrandImage && bootSourceUrl) {
    await applyCachedBrandIcon(cachedBrandImage, bootSourceUrl);
  }
  windowState.track(mainWindow);
  applicationMenu.applyVisibility(mainWindow);
  browserPanel.registerWindowShortcuts(mainWindow);

  // Native fullscreen is independent of the DOM Fullscreen API. The preload
  // also reads the initial value, so reloading in fullscreen keeps its layout.
  const publishFullscreen = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send("jidai:window-fullscreen", mainWindow.isFullScreen());
  };
  mainWindow.on("enter-full-screen", publishFullscreen);
  mainWindow.on("leave-full-screen", publishFullscreen);

  const trackedWindow = mainWindow;
  const windowInView = trackWindowInView({
    window: trackedWindow,
    powerMonitor,
    alwaysInView: remoteDebugPort > 0,
    publish: (inView) => {
      if (!trackedWindow.isDestroyed()) trackedWindow.webContents.send("jidai:window-in-view", inView);
    },
  });
  mainWindowInView = windowInView;

  mainWindow.webContents.on("context-menu", (_event, params) => {
    void nativeContextMenus.showEditing(params).catch((error) => {
      console.warn("[context-menu] Could not open editing menu", error);
    });
  });

  mainWindow.on("page-title-updated", (event) => {
    event.preventDefault();
    mainWindow?.setTitle(currentDisplayAppName);
  });
  mainWindow.setTitle(currentDisplayAppName);

  const endWindowShow = startupPhase("window.show");
  mainWindow.once("ready-to-show", () => {
    mainWindow?.setTitle(currentDisplayAppName);
    if (process.platform === "win32") mainWindow?.setSkipTaskbar(false);
    if (restoredWindow.maximized) mainWindow?.maximize();
    mainWindow?.show();
    endWindowShow();
    resolveShortcutWindowReady();
  });

  // Windows only: never start a staged update while the session is ending.
  mainWindow.on("session-end", () => {
    desktopAnalytics?.close();
    holdInstallForSessionEnd();
  });

  mainWindow.on("closed", () => {
    browserPanel.destroy();
    windowInView.dispose();
    if (mainWindowInView === windowInView) mainWindowInView = null;
    mainWindow = null;
  });

  const recoverRendererCrash = createRendererCrashRecovery({
    reload: () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      mainWindow.webContents.reload();
    },
    onRepeatedCrash: (details) => {
      dialog.showErrorBox(
        `${APP_NAME} could not recover`,
        `The app renderer stopped repeatedly (${details.reason ?? "unknown reason"}). Quit and reopen Jidai. Your workspace files were not deleted.`,
      );
    },
  });
  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    if (quitInProgress()) return;
    desktopAnalytics?.rendererGone(details.reason);
    recoverRendererCrash(details);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url, frameName }) => {
    // The computer use watch view, popped out of the chat (see computer-popout.ts).
    // The chat renders into it, so it never loads anything else.
    const computerPopout = computerPopoutWindowOptions({ url, frameName });
    if (computerPopout) return { action: "allow", overrideBrowserWindowOptions: computerPopout };
    const floatingView = floatingViewWindowOptions({ url, frameName, dark: nativeTheme.shouldUseDarkColors });
    if (floatingView) return { action: "allow", overrideBrowserWindowOptions: floatingView };

    // `#second` in a document, or an address that couldn't be read: it leads nowhere, and least of all into the app's own folder.
    if (isOwnPage(url)) return { action: "deny" };

    // A link in an answer can name any file, also one that is a program. It is shown where it lies and never started.
    if (url.startsWith("file://")) {
      try {
        shell.showItemInFolder(fileURLToPath(url));
      } catch {
        // An address that names no file on this computer.
      }
      return { action: "deny" };
    }

    if (/^https?:\/\//i.test(url)) {
      // Transcript links and local previews belong in the thread's browser,
      // never an unmanaged BrowserWindow. Explicit external/auth actions use
      // the shell bridge and do not pass through this popup handler.
      browserPanel.routeBlockedMainWindowNavigation(url);
    } else if (/^(?:mailto|tel):/i.test(url)) {
      runDetachedTask("open external URL", () => openExternalUrl(url));
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("did-create-window", (child, { frameName }) => {
    if (!floatingViewWindowOptions({ url: "about:blank", frameName })) return;
    const kind = frameName === BROWSER_POPOUT_NAME ? "browser" : "artifact";
    attachFloatingViewWindow(child, kind);
    applicationMenu.applyVisibility(child);
    if (kind === "browser") browserPanel.adoptPopOutWindow(child);
    const closeWithMain = () => { if (!child.isDestroyed()) child.close(); };
    trackedWindow.once("closed", closeWithMain);
    child.once("closed", () => trackedWindow.off("closed", closeWithMain));
  });

  mainWindow.webContents.on("did-create-window", (child, { frameName }) => {
    if (!COMPUTER_POPOUT_NAME.test(frameName)) return;
    // Above other apps' windows, so the agent's work stays visible while Jidai is behind them.
    attachComputerPopoutWindow(child);
    const closeWithMain = () => { if (!child.isDestroyed()) child.close(); };
    mainWindow?.once("closed", closeWithMain);
    child.once("closed", () => mainWindow?.off("closed", closeWithMain));
  });

  // A link clicked in the inline PDF viewer reaches both handlers below for
  // the same navigation (`did-start-navigation` first, then `will-navigate`),
  // so open each blocked URL once instead of in two browser tabs.
  let lastRoutedNavigation = null;
  const routeBlockedNavigationOnce = (url) => {
    const now = Date.now();
    if (lastRoutedNavigation?.url === url && now - lastRoutedNavigation.at < 1000) return;
    lastRoutedNavigation = { url, at: now };
    browserPanel.routeBlockedMainWindowNavigation(url);
  };

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (isOwnPage(url)) return;
    event.preventDefault();
    routeBlockedNavigationOnce(url);
  });

  // `will-navigate` does NOT fire for CDP `Page.navigate` (it behaves like
  // loadURL), so agent automation that picks the wrong CDP target — the app
  // window itself is the first page target when no browser tab exists — used
  // to replace the entire workspace UI with the website, with no way back
  // (#2000). Catch those at `did-start-navigation`, cancel the load, and
  // reroute the URL into a built-in browser tab instead.
  let mainNavigationRevision = 0;
  mainWindow.webContents.on("did-start-navigation", (_event, url, isInPlace, isMainFrame) => {
    if (!isMainFrame || isInPlace) return;
    const revision = ++mainNavigationRevision;
    if (isOwnPage(url)) return;
    // Capture the originating contents: the window may be replaced before
    // Chromium has unwound its navigation callback. Never stop its successor.
    const contents = mainWindow.webContents;
    const previousUrl = contents.getURL();
    deferBrowserStop(contents, () => mainWindow?.webContents === contents
      && mainNavigationRevision === revision && contents.getURL() === previousUrl);
    routeBlockedNavigationOnce(url);
  });

  const showOwnPage = () => PAGE_SERVED_FROM ? mainWindow.loadURL(PAGE_SERVED_FROM) : mainWindow.loadFile(PAGE_FILE);
  // An address nobody can read leads to an empty page, and neither handler above is asked about it. Then the app's own page comes back.
  mainWindow.webContents.on("did-navigate", (_event, url) => {
    if (!isOwnPage(url)) setImmediate(() => { if (mainWindow && !mainWindow.isDestroyed()) runDetachedTask("show the app's own page again", showOwnPage); });
  });
  await showOwnPage();

  return mainWindow;
}

registerSessionPins({
  ipcMain,
  directory: userDataPath,
  isTrusted: event => Boolean(mainWindow && event.sender === mainWindow.webContents && event.senderFrame === event.sender.mainFrame),
});

ipcMain.on("jidai:app-packaged-sync", (event) => {
  event.returnValue = app.isPackaged;
});
ipcMain.on("jidai:desktop-distribution-sync", (event) => {
  event.returnValue = DESKTOP_DISTRIBUTION;
});
ipcMain.on("jidai:window-fullscreen-sync", (event) => {
  event.returnValue = BrowserWindow.fromWebContents(event.sender)?.isFullScreen() ?? false;
});
ipcMain.on("jidai:window-in-view-sync", (event) => {
  event.returnValue = event.sender === mainWindow?.webContents ? mainWindowInView?.inView() ?? true : true;
});
const fromAnalyticsFrame = (event) => Boolean(mainWindow && event.sender === mainWindow.webContents && event.senderFrame === event.sender.mainFrame);
ipcMain.on("jidai:analytics:launch-id", (event) => {
  event.returnValue = fromAnalyticsFrame(event) ? desktopAnalytics?.launchId ?? null : null;
});
ipcMain.on("jidai:analytics:configure", (event) => {
  event.returnValue = false;
  if (!fromAnalyticsFrame(event)) return;
  event.returnValue = desktopAnalytics?.configure(null, "") === true;
});
ipcMain.handle("jidai:analytics:enqueue", (event, name, properties) => fromAnalyticsFrame(event)
  && desktopAnalytics?.enqueue(name, properties) === true);
ipcMain.on("jidai:analytics:flush", (event) => {
  if (fromAnalyticsFrame(event)) void desktopAnalytics?.flush();
});
ipcMain.on("jidai:analytics:ready", (event) => {
  if (fromAnalyticsFrame(event)) desktopAnalytics?.advance("app_ready");
});

ipcMain.handle("jidai:desktop", handleDesktopInvoke);
const desktopStreamFetch = createDesktopStreamFetch((url, init) => fetchFiniteDesktopHttp(url, init, electronNet.fetch));
ipcMain.on(DESKTOP_STREAM_FETCH_CHANNEL, (event, payload) => {
  const [port] = event.ports;
  if (!port || event.ports.length !== 1 || !Array.isArray(payload) || event.sender !== mainWindow?.webContents
    || event.senderFrame !== event.sender.mainFrame) {
    for (const rejected of event.ports) rejected.close();
    return;
  }
  const [url, init] = payload;
  void desktopStreamFetch(event.sender, port, url, init);
});
ipcMain.handle("jidai:shell:openExternal", async (_event, url) => {
  if (typeof url !== "string" || url.trim().length === 0) {
    return { ok: false, error: "empty url" };
  }
  return openExternalUrl(url.trim());
});
/**
 * Help > Restart with Debugging (and without): the way to open the debug port
 * of an installed app for a support session without a terminal. Only the
 * native menu calls this, and turning it on asks first.
 */
async function restartForDebugging(debugging) {
  if (debugging) {
    /** @type {import("electron").MessageBoxOptions} */
    const options = {
      type: "warning",
      buttons: ["Restart with Debugging", "Cancel"],
      defaultId: 1,
      cancelId: 1,
      message: `Restart ${APP_NAME} with debugging?`,
      detail: `While debugging is on, other programs on this computer can inspect and control ${APP_NAME}, including your signed-in account. Turn it on only when you are working with someone you trust to look into a problem. It turns off when you quit ${APP_NAME} or choose Help > Restart without Debugging.`,
    };
    const { response } = mainWindow && !mainWindow.isDestroyed()
      ? await dialog.showMessageBox(mainWindow, options)
      : await dialog.showMessageBox(options);
    if (response !== 0) return;
  }
  const port = debugging ? await pickRemoteDebugPort() : 0;
  // A launch that set the variable would otherwise pass it on to the restart.
  if (!debugging) delete process.env.JIDAI_ELECTRON_REMOTE_DEBUG_PORT;
  try {
    mainWindow?.webContents.session.flushStorageData();
    session.defaultSession.flushStorageData();
  } catch {
    // Best effort: never block the restart on a flush failure.
  }
  app.relaunch({ args: remoteDebugRelaunchArgs(process.argv.slice(1), port) });
  app.quit();
}

ipcMain.handle("jidai:shell:relaunch", async () => {
  app.relaunch();
  app.quit();
});
ipcMain.handle("jidai:system:architecture", async () => resolveArchitectureInfo());

// ── Terminal IPC ────────────────────────────────────────────────────────
ipcMain.handle("jidai:terminal:create", async (event, options = {}) => {
  const cwd = await resolveTerminalCwd(options?.cwd);
  const cols = Number.isFinite(options?.cols) ? Math.max(20, Math.floor(options.cols)) : 80;
  const rows = Number.isFinite(options?.rows) ? Math.max(5, Math.floor(options.rows)) : 24;
  const terminalId = `term_${nextTerminalId++}`;
  const shellPath = defaultTerminalShell();
  const child = pty.spawn(shellPath, [], {
    name: "xterm-256color",
    cols,
    rows,
    cwd,
    env: {
      ...process.env,
      TERM: "xterm-256color",
      COLORTERM: "truecolor",
      JIDAI_TERMINAL: "1",
    },
  });

  terminalProcesses.set(terminalId, { process: child, webContentsId: event.sender.id });
  event.sender.once("destroyed", () => killTerminalsForWebContents(event.sender.id));
  child.onData((data) => {
    if (event.sender.isDestroyed()) return;
    event.sender.send("jidai:terminal:data", { terminalId, data });
  });
  child.onExit(({ exitCode, signal }) => {
    terminalProcesses.delete(terminalId);
    if (event.sender.isDestroyed()) return;
    event.sender.send("jidai:terminal:exit", { terminalId, exitCode, signal });
  });

  return { terminalId };
});
ipcMain.handle("jidai:terminal:write", (event, terminalId, data) => {
  const terminal = terminalForSender(event, terminalId);
  if (!terminal || typeof data !== "string") return;
  terminal.process.write(data);
});
ipcMain.handle("jidai:terminal:resize", (event, terminalId, cols, rows) => {
  const terminal = terminalForSender(event, terminalId);
  if (!terminal || !Number.isFinite(cols) || !Number.isFinite(rows)) return;
  terminal.process.resize(Math.max(20, Math.floor(cols)), Math.max(5, Math.floor(rows)));
});
ipcMain.handle("jidai:terminal:kill", (event, terminalId) => {
  const terminal = terminalForSender(event, terminalId);
  if (!terminal) return;
  killTerminal(String(terminalId));
});

browserPanel.registerIpc(ipcMain);
// Native popups cannot be seen or clicked over CDP. In development only, let the
// app's main frame read the open/last menu as plain data and choose an item.
if (isDevMode && !app.isPackaged) {
  const fromMainFrame = (event) => Boolean(mainWindow) && event.sender === mainWindow.webContents && event.senderFrame === mainWindow.webContents.mainFrame;
  ipcMain.handle("jidai:context-menu:inspect", (event) => (fromMainFrame(event) ? nativeContextMenus.inspect() : null));
  ipcMain.handle("jidai:context-menu:choose", (event, id) => fromMainFrame(event) && nativeContextMenus.choose(id));
  ipcMain.handle("jidai:context-menu:dismiss", (event) => {
    if (!fromMainFrame(event)) return false;
    const { open } = nativeContextMenus.inspect();
    nativeContextMenus.close();
    return open;
  });
}
registerMigrationIpc({ app, ipcMain });
function updatePolicyDenOrigin(bootstrap) {
  if (bootstrap.apiBaseUrl) return sandboxFeatureDenOrigin(bootstrap.apiBaseUrl);
  const webOrigin = sandboxFeatureDenOrigin(bootstrap.baseUrl);
  return webOrigin;
}
function readPackagedBuildEpoch() {
  if (!app.isPackaged) return null;
  try {
    const stamp = JSON.parse(readFileSync(path.join(app.getAppPath(), "electron", "generated", "jidai-build-info.json"), "utf8"));
    return typeof stamp?.buildEpoch === "string" ? stamp.buildEpoch : null;
  } catch {
    return null;
  }
}
const packagedBuildEpoch = readPackagedBuildEpoch();
const updateGrace = createUpdateGraceStore(path.join(app.getPath("userData"), UPDATE_GRACE_FILENAME), packagedBuildEpoch);
const readDesktopUpdatePolicy = createUpdatePolicyReader({
  distribution: DESKTOP_DISTRIBUTION.flavor,
  allowsGrace: () => {
    const bootstrap = workspaceStore.readDesktopBootstrapConfigSync();
    return updateGrace.allows(bootstrap.enterpriseActivation, sandboxFeatureDenOrigin(bootstrap.baseUrl), updatePolicyDenOrigin(bootstrap));
  },
  // Until there is an address of ours, nobody is asked for a new version.
  readDevice: async () => ({ managed: true, mode: "managed", source: "no-address" }),
  readDen: async (refresh = false) => readDesktopUpdateMode({
    server: await runtimeManager.jidaiServerInfo(),
    runtimeDb: process.env.JIDAI_RUNTIME_DB?.trim() || path.join(path.dirname(resolveJidaiServerConfigPath()), "runtime.sqlite"),
    origin: updatePolicyDenOrigin(workspaceStore.readDesktopBootstrapConfigSync()),
    refresh,
  }),
});
const { ensureAutoUpdater, holdInstallForSessionEnd, prepareForQuit } = registerUpdaterIpc({
  readUpdatePolicy: readDesktopUpdatePolicy,
  app,
  ipcMain,
  getMainWindow: () => mainWindow,
  appIdentifier: DESKTOP_DISTRIBUTION.appIdentifier,
  manifestChannel: "latest",
  electronNet,
  shell,
  systemPreferences,
  distribution: DESKTOP_DISTRIBUTION.flavor,
  platform: process.platform,
  arch: process.arch,
});
prepareUpdaterForQuit = prepareForQuit;

if (!ownsProfile) {
  if (isDevMode && !app.isPackaged) {
    console.error(`[jidai] Another Jidai dev instance already holds this profile directory:
  ${app.getPath("userData")}
The second process is exiting so its CDP port is released.
Run this worktree with an isolated profile: JIDAI_DEV_PROFILE=auto pnpm dev
or use: pnpm dev:worktree`);
    app.exit(1);
    setImmediate(() => process.exit(1));
  } else {
    app.quit();
  }
} else {
  app.on("before-quit", (event) => quitSequencer.handleBeforeQuit(event));
  app.on("will-quit", () => quitSequencer.handleWillQuit());
  app.once("quit", () => desktopAnalytics?.close({ clean: !startupFailed }));

  app.on("second-instance", () => {
    runDetachedTask("focus second instance", async () => {
      const win = await createMainWindow();
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    });
  });

  app.whenReady().then(() => withStartupPhase("bootstrap.apply", async () => {
    endAppReady();
    const systemCaCertificates = await runtimeManager.systemCaCertificates();
    session.defaultSession.setCertificateVerifyProc(createSystemCaCertificateVerifyProc(systemCaCertificates));
    installMediaPermissionHandlers(session, () => mainWindow);
    session.defaultSession.registerPreloadScript({ type: "frame", filePath: path.join(__dirname, "frames.cjs") });
    await runPendingNukeCleanup({
      env: process.env,
      homedir: os.homedir(),
      platform: process.platform,
      userDataPath: app.getPath("userData"),
    }).catch((error) => {
      console.warn("[nuke] pending cleanup failed", error);
    });
    const bootstrapConfig = await workspaceStore.getDesktopBootstrapConfig();
    currentDisplayAppName = applyBrandAppName(
      BLANK_SLATE_LAUNCH.enabled ? null : bootstrapConfig.brandAppName,
      {
      fallbackName: APP_NAME,
      platform: process.platform,
      updateElectronAppName: true,
      runtimeProcess: process,
      app,
      applicationMenu,
      },
    );
    if (process.platform === "win32" && !BLANK_SLATE_LAUNCH.enabled) {
      registerWindowsDisplayShortcut();
    }
    if (process.platform !== "linux" && !BLANK_SLATE_LAUNCH.enabled) {
      await applyDesktopBootstrapBrandIcon(bootstrapConfig, applyBrandIconUrl);
    }
    applicationMenu.install();
    await runtimeManager.prepareFreshRuntime().catch(() => undefined);

    // Use Tauri's existing workspace state file as canonical so rollback and
    // Electron see the same workspace list. Import the short-lived
    // Electron-only filename only when the shared file is missing.
    await workspaceStore.migrateLegacyElectronWorkspaceStateIfNeeded();
    // Public first launch uses the same folder as the chat-first composer.
    // Provision it before the renderer and runtime read the workspace list.
    const firstLaunchWorkspaceFailure = !bootstrapConfig.fromFile
      ? await workspaceStore.bootstrapFirstLaunchWorkspace()
      : null;
    if (firstLaunchWorkspaceFailure) {
      console.warn("[workspace] default folder unavailable; continuing without a workspace", firstLaunchWorkspaceFailure);
    }
    await uiControlServer.start().catch((error) => {
      console.warn("[ui-control] failed to start", error);
    });
    startRuntimeBootstrap();

    const win = await createMainWindow();
    if (firstLaunchWorkspaceFailure) {
      runDetachedTask("show default workspace warning", () => dialog.showMessageBox(win, {
        type: "warning",
        message: "Jidai could not prepare its default folder",
        detail: `Jidai is open without a workspace. Use Add workspace in the sidebar to choose another folder.\n\n${firstLaunchWorkspaceFailure.error}`,
        buttons: ["Continue"],
      }));
    }
    if (process.platform === "linux" && !BLANK_SLATE_LAUNCH.enabled) {
      await applyDesktopBootstrapBrandIcon(bootstrapConfig, applyBrandIconUrl);
    }
    if (!BLANK_SLATE_LAUNCH.enabled) {
      setTimeout(() => {
        void linuxDesktopIntegration.maybePrompt(win).catch((error) => {
          console.warn("[desktop-integration] prompt failed", error);
        });
      }, 500);
    }

    // Initialize the packaged updater after the window is up so the user sees
    // a working app first. Renderer-owned checks pass the selected release
    // channel explicitly, avoiding stale stable-feed results for alpha users.
    runDetachedTask("initialize updater", ensureAutoUpdater);
  })).catch((error) => {
    console.error("[desktop] startup failed", error);
    // A quit that arrives mid-startup aborts the pending window load and
    // rejects this chain. showErrorBox is a synchronous modal: raised here it
    // would block the main thread, and the quit, until someone dismissed it.
    if (quitInProgress()) return;
    startupFailed = true;
    desktopAnalytics?.startupFailed();
    dialog.showErrorBox(
      `${APP_NAME} could not start`,
      "Jidai hit an unexpected startup error. Quit and reopen the app. If it continues, switch to a Stable build and share the diagnostics with support.",
    );
    app.quit();
  });

  app.on("activate", () => {
    runDetachedTask("activate window", async () => {
      const win = await createMainWindow();
      win.show();
      win.focus();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
