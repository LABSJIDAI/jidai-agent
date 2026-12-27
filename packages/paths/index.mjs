import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export const MAX_CONFIG_ROOT_LENGTH = 4_096;
const FORBIDDEN_CONFIG_ROOT_CHARS = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;

function pathApi(platform) {
  return platform === "win32" ? path.win32 : path.posix;
}

function invalidWindowsWorkspaceRoot(value) {
  const error = new TypeError(`Invalid Windows workspace root: ${value}`);
  Object.defineProperty(error, "code", { value: "invalid_workspace_root" });
  return error;
}

function isWindowsDeviceNamespace(value) {
  return /^\\\\[?.]\\/.test(value);
}

/**
 * Normalizes Windows verbatim drive and UNC paths without consulting the
 * filesystem. Missing drives and disconnected shares must remain unchanged so
 * callers can report their real accessibility error instead of resolving them
 * against another drive.
 */
export function normalizeWorkspaceRootPath(value, opts) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed || optionPlatform(opts) !== "win32") return trimmed;

  const windowsPath = trimmed.replace(/\//g, "\\");
  let normalized = windowsPath;
  if (windowsPath.startsWith("\\\\?\\")) {
    const verbatimPath = windowsPath.slice(4);
    if (/^UNC(?:\\|$)/i.test(verbatimPath)) {
      const uncPath = verbatimPath.slice(3).replace(/^\\/, "");
      const [server, share] = uncPath.split("\\");
      if (!server || !share) throw invalidWindowsWorkspaceRoot(trimmed);
      normalized = `\\\\${uncPath}`;
    } else {
      if (!/^[A-Za-z]:\\/.test(verbatimPath)) throw invalidWindowsWorkspaceRoot(trimmed);
      normalized = verbatimPath;
    }
  }

  if (isWindowsDeviceNamespace(normalized)) {
    throw invalidWindowsWorkspaceRoot(trimmed);
  }

  if (/^[A-Za-z]:(?!\\)/.test(normalized)) {
    throw invalidWindowsWorkspaceRoot(trimmed);
  }
  if (normalized.startsWith("\\")) {
    if (!normalized.startsWith("\\\\")) throw invalidWindowsWorkspaceRoot(trimmed);
    const [server, share] = normalized.slice(2).split("\\");
    if (!server || !share) throw invalidWindowsWorkspaceRoot(trimmed);
  }
  return normalized;
}

function optionEnv(opts) {
  return opts?.env ?? process.env;
}

function optionPlatform(opts) {
  return opts?.platform ?? process.platform;
}

// Windows environment names are case-insensitive (`Path` and `PATH` are one
// variable), but plain objects copied from process.env are not. On Windows
// these helpers match names case-insensitively and let the last write win, as
// assigning to the real environment does. Other platforms keep exact names.
function sameEnvName(left, right, platform) {
  return platform === "win32" ? left.toUpperCase() === right.toUpperCase() : left === right;
}

/** Returns the spelling `env` uses for `name`, or undefined when unset. */
export function envKey(env, name, opts) {
  if (!env) return undefined;
  const platform = optionPlatform(opts);
  if (platform !== "win32") return Object.prototype.hasOwnProperty.call(env, name) ? name : undefined;
  let found;
  for (const key of Object.keys(env)) {
    if (sameEnvName(key, name, platform)) found = key;
  }
  return found;
}

/** Removes `name` from `env`, including every other spelling of it on Windows. */
export function deleteEnv(env, name, opts) {
  const platform = optionPlatform(opts);
  for (const key of Object.keys(env)) {
    if (sameEnvName(key, name, platform)) delete env[key];
  }
  return env;
}

/** Sets `name` in `env`, keeping the spelling it already has on Windows. */
export function setEnv(env, name, value, opts) {
  const key = envKey(env, name, opts) ?? name;
  deleteEnv(env, name, opts);
  env[key] = value;
  return env;
}

/**
 * Merges environment layers so later layers win. On Windows a later `PATH`
 * replaces an earlier `Path` instead of producing two entries, which a child
 * process would otherwise resolve by spelling rather than by layer order.
 */
export function mergeEnv(layers, opts) {
  const merged = {};
  if (optionPlatform(opts) !== "win32") return Object.assign(merged, ...layers);
  const keys = new Map();
  for (const layer of layers) {
    for (const [name, value] of Object.entries(layer ?? {})) {
      const folded = name.toUpperCase();
      const key = keys.get(folded) ?? name;
      keys.set(folded, key);
      merged[key] = value;
    }
  }
  return merged;
}

function envLookup(env, key, opts) {
  const name = envKey(env, key, opts);
  return name === undefined ? undefined : env[name];
}

function envValue(env, key, opts) {
  return String(envLookup(env, key, opts) ?? "").trim();
}

function envRawValue(env, key, opts) {
  const value = envLookup(env, key, opts);
  return typeof value === "string" ? value : "";
}

function optionHomeDir(opts) {
  const configured = opts?.homeDir?.trim();
  if (configured) return configured;
  const env = optionEnv(opts);
  const platform = optionPlatform(opts);
  const fromEnv = platform === "win32"
    ? envValue(env, "USERPROFILE", opts) || envValue(env, "HOME", opts)
    : envValue(env, "HOME", opts);
  return fromEnv || homedir();
}

function defaultJidaiConfigDir(opts) {
  const env = optionEnv(opts);
  const platform = optionPlatform(opts);
  const paths = pathApi(platform);
  const homeDir = optionHomeDir(opts);
  if (platform === "win32") {
    const appData = envValue(env, "APPDATA", opts);
    const root = appData || paths.join(homeDir, "AppData", "Roaming");
    return paths.join(root, "jidai-agent");
  }
  const xdgConfigHome = envValue(env, "XDG_CONFIG_HOME", opts);
  const root = xdgConfigHome || paths.join(homeDir, ".config");
  return paths.join(root, "jidai-agent");
}

export function jidaiConfigDir(opts) {
  const env = optionEnv(opts);
  const platform = optionPlatform(opts);
  const paths = pathApi(platform);
  const override = envValue(env, "JIDAI_SERVER_CONFIG", opts);
  if (override) return paths.dirname(paths.resolve(override));
  return defaultJidaiConfigDir(opts);
}

export function jidaiServerConfigPath(opts) {
  const env = optionEnv(opts);
  const platform = optionPlatform(opts);
  const paths = pathApi(platform);
  const override = envValue(env, "JIDAI_SERVER_CONFIG", opts);
  if (override) return paths.resolve(override);
  return paths.join(defaultJidaiConfigDir(opts), "server.json");
}

export function jidaiEnvStorePath(opts) {
  const env = optionEnv(opts);
  const platform = optionPlatform(opts);
  const paths = pathApi(platform);
  const override = envValue(env, "JIDAI_ENV_STORE", opts);
  if (override) return paths.resolve(override);
  return paths.join(defaultJidaiConfigDir(opts), "env.json");
}

function safeConfigRoot(value, paths) {
  return value.length > 0
    && value.length <= MAX_CONFIG_ROOT_LENGTH
    && paths.isAbsolute(value)
    && !FORBIDDEN_CONFIG_ROOT_CHARS.test(value);
}

export function globalEngineConfigDir(opts) {
  const env = optionEnv(opts);
  const platform = optionPlatform(opts);
  const paths = pathApi(platform);
  // Never the variable another program of this kind goes by: that one is about the person's own.
  const configuredDirectory = envRawValue(env, "JIDAI_ENGINE_CONFIG_DIR", opts);
  if (safeConfigRoot(configuredDirectory, paths)) return configuredDirectory;

  const configuredRoot = envRawValue(env, "XDG_CONFIG_HOME", opts);
  const configRoot = safeConfigRoot(configuredRoot, paths)
    ? configuredRoot
    : paths.join(optionHomeDir(opts), ".config");
  return paths.join(configRoot, "jidai-agent");
}

export function resolveGlobalEngineConfigPath(opts) {
  const platform = optionPlatform(opts);
  const paths = pathApi(platform);
  const base = globalEngineConfigDir(opts);
  const jsonc = paths.join(base, "jidai-code.jsonc");
  const json = paths.join(base, "jidai-code.json");
  if (existsSync(jsonc)) return jsonc;
  if (existsSync(json)) return json;
  return jsonc;
}

/** Where the engine looks in a folder: ours, and after that what the program it comes from has left there. Only ours is written. */
export const ENGINE_FOLDERS = [".jidai-code", ".opencode"]; // theirs: the second
/** Its settings files in such a folder and beside it, in the same order. */
export const ENGINE_SETTINGS = ["jidai-code.jsonc", "jidai-code.json", "opencode.jsonc", "opencode.json"]; // theirs: the last two
/** The name the engine answers to when it is asked who somebody is, and what the settings it is given begin with inside it. */
export const ENGINE_USER = "opencode"; // theirs
export const ENGINE_INSIDE = "OPENCODE_"; // theirs

export function workspaceEngineConfigCandidates(workspaceRoot) {
  return [
    path.join(workspaceRoot, "jidai-code.jsonc"),
    path.join(workspaceRoot, "jidai-code.json"),
    path.join(workspaceRoot, ".jidai-code", "jidai-code.jsonc"),
    path.join(workspaceRoot, ".jidai-code", "jidai-code.json"),
  ];
}

export function resolveWorkspaceEngineConfigPath(workspaceRoot) {
  const candidates = workspaceEngineConfigCandidates(workspaceRoot);
  // A new one goes into the hidden folder: what somebody opens is theirs, and a settings file in it would only puzzle them.
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[2];
}

function desktopConfigDir(opts) {
  const env = optionEnv(opts);
  const platform = optionPlatform(opts);
  const paths = pathApi(platform);
  const xdgConfigHome = envValue(env, "XDG_CONFIG_HOME", opts);
  if (xdgConfigHome) return xdgConfigHome;
  if (platform === "win32") {
    const localAppData = envValue(env, "LOCALAPPDATA", opts);
    if (localAppData) return localAppData;
    return paths.join(optionHomeDir(opts), "AppData", "Local");
  }
  return paths.join(optionHomeDir(opts), ".config");
}

export function desktopBootstrapPath(opts) {
  const env = optionEnv(opts);
  const platform = optionPlatform(opts);
  const paths = pathApi(platform);
  const override = envValue(env, "JIDAI_DESKTOP_BOOTSTRAP_PATH", opts);
  if (override) return override;
  if (envValue(env, "JIDAI_DEV_MODE", opts) === "1" && opts?.userDataDir) {
    return paths.join(opts.userDataDir, "jidai-dev-data", "home", ".config", "jidai-agent", "desktop-bootstrap.json");
  }
  return paths.join(desktopConfigDir(opts), "jidai-agent", "desktop-bootstrap.json");
}

export function legacyDesktopBootstrapPath(opts) {
  const platform = optionPlatform(opts);
  const paths = pathApi(platform);
  // Existing installers may have written this file using USERPROFILE/HOME while
  // Electron used os.homedir(). optionHomeDir accepts an explicit homeDir but
  // otherwise checks the same env variables before os.homedir(), so both legacy
  // locations continue to resolve for normal installs.
  return paths.join(optionHomeDir(opts), ".config", "jidai-agent", "desktop-bootstrap.json");
}

export function expandHomePath(value, opts) {
  if (value === "~") return optionHomeDir(opts);
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return pathApi(optionPlatform(opts)).join(optionHomeDir(opts), value.slice(2));
  }
  return value;
}

export function jidaiServerDataDir(opts) {
  const env = optionEnv(opts);
  const platform = optionPlatform(opts);
  const paths = pathApi(platform);
  const override = envValue(env, "JIDAI_DATA_DIR", opts);
  if (override) return expandHomePath(override, opts);
  return paths.join(optionHomeDir(opts), ".jidai-agent", "server");
}

export function engineDataDirs(opts) {
  const env = optionEnv(opts);
  const platform = optionPlatform(opts);
  const paths = pathApi(platform);
  const homeDir = optionHomeDir(opts);
  const dirs = [];
  const xdgDataHome = envValue(env, "XDG_DATA_HOME", opts);
  if (xdgDataHome) dirs.push(paths.join(xdgDataHome, "jidai-agent"));
  dirs.push(paths.join(homeDir, ".local", "share", "jidai-agent"));
  if (platform === "darwin") dirs.push(paths.join(homeDir, "Library", "Application Support", "jidai-agent"));
  if (platform === "win32") {
    const appData = envValue(env, "APPDATA", opts) || paths.join(homeDir, "AppData", "Roaming");
    dirs.push(paths.join(appData, "jidai-agent"));
  }
  return Array.from(new Set(dirs));
}

/** Where the engine's database can lie. */
export function engineDbCandidates(opts) {
  const env = optionEnv(opts);
  const platform = optionPlatform(opts);
  const paths = pathApi(platform);
  const dirs = Array.from(new Set([...(opts?.dataDirs ?? []), ...engineDataDirs(opts)]));
  const override = envValue(env, "JIDAI_ENGINE_DB", opts);
  if (override) {
    if (paths.isAbsolute(override)) return [override];
    return dirs.map((dir) => paths.join(dir, override));
  }

  return dirs.map((dir) => paths.join(dir, "engine.db"));
}

export function engineCacheDirs(opts) {
  const env = optionEnv(opts);
  const platform = optionPlatform(opts);
  const paths = pathApi(platform);
  const dirs = [];
  const xdgCacheHome = envValue(env, "XDG_CACHE_HOME", opts);
  if (xdgCacheHome) dirs.push(paths.join(xdgCacheHome, "jidai-agent"));
  dirs.push(paths.join(optionHomeDir(opts), ".cache", "jidai-agent"));
  return Array.from(new Set(dirs));
}
