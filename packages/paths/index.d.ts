export type PathEnv = Record<string, string | undefined>;

export interface PathOptions {
  env?: PathEnv;
  homeDir?: string;
  platform?: NodeJS.Platform;
  userDataDir?: string;
}

export interface EngineDbPathOptions extends PathOptions {
  /** More folders to look for the engine's data in, before the usual ones. */
  dataDirs?: string[];
  /** Channel used when ENGINE_CHANNEL is unset. */
  defaultChannel?: string;
}

export declare const MAX_CONFIG_ROOT_LENGTH: 4096;

export type EnvPlatformOptions = Pick<PathOptions, "platform">;

/** Returns the spelling `env` uses for `name`; Windows names match case-insensitively. */
export declare function envKey(env: PathEnv | undefined, name: string, opts?: EnvPlatformOptions): string | undefined;
/** Removes `name` from `env`, including every other spelling of it on Windows. */
export declare function deleteEnv<T extends PathEnv>(env: T, name: string, opts?: EnvPlatformOptions): T;
/** Sets `name` in `env`, keeping the spelling it already has on Windows. */
export declare function setEnv<T extends PathEnv>(env: T, name: string, value: string | undefined, opts?: EnvPlatformOptions): T;
/** Merges environment layers so later layers win, with one entry per Windows name. */
export declare function mergeEnv(layers: ReadonlyArray<PathEnv | null | undefined>, opts?: EnvPlatformOptions): PathEnv;

export declare function normalizeWorkspaceRootPath(value: unknown, opts?: PathOptions): string;
export declare function jidaiConfigDir(opts?: PathOptions): string;
export declare function jidaiServerConfigPath(opts?: PathOptions): string;
export declare function jidaiEnvStorePath(opts?: PathOptions): string;
export declare function globalEngineConfigDir(opts?: PathOptions): string;
export declare function resolveGlobalEngineConfigPath(opts?: PathOptions): string;
export declare function workspaceEngineConfigCandidates(workspaceRoot: string): string[];
export declare function resolveWorkspaceEngineConfigPath(workspaceRoot: string): string;
export declare function desktopBootstrapPath(opts?: PathOptions): string;
export declare function legacyDesktopBootstrapPath(opts?: PathOptions): string;
export declare function expandHomePath(value: string, opts?: PathOptions): string;
export declare function jidaiServerDataDir(opts?: PathOptions): string;
export declare function engineDataDirs(opts?: PathOptions): string[];
export declare function engineDbCandidates(opts?: EngineDbPathOptions): string[];
export declare function engineCacheDirs(opts?: PathOptions): string[];
export declare const ENGINE_FOLDERS: readonly string[];
export declare const ENGINE_SETTINGS: readonly string[];
export declare const ENGINE_USER: string;
export declare const ENGINE_INSIDE: string;
