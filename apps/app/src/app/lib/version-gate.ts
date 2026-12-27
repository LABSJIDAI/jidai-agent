import { desktopFetchViaMain } from "./desktop";
import { isDesktopRuntime } from "./runtime-env";
import type { ReleaseChannel } from "../types";

/** Which versions may be installed. What isn't set limits nothing. */
export type UpdatePolicy = {
  allowedDesktopVersions?: string[];
  allowAlphaUpdates?: boolean;
};

export type AppVersionMetadata = {
  minAppVersion: string;
  latestAppVersion: string;
  publishedDesktopVersions: string[];
};

/** Nobody answers here. An address of our own takes its place before updates are switched on. */
const VERSION_ADDRESS = "https://api.cloud.invalid/v1/app-version";
const VERSION_TIMEOUT_MS = 12_000;

declare global {
  interface Window {
    __jidaiReadDesktopVersionMetadataEval?: () => AppVersionMetadata | Promise<AppVersionMetadata>;
  }
}

type ParsedVersion = {
  release: number[];
  prerelease: string[];
};

function parseComparableVersion(value: string): ParsedVersion | null {
  const normalized = value.trim().replace(/^v/i, "");
  if (!normalized) return null;

  const [versionCore] = normalized.split("+", 1);
  if (!versionCore) return null;

  const [releasePart, prereleasePart = ""] = versionCore.split("-", 2);
  const release = releasePart.split(".").map((segment) => Number(segment));
  if (!release.length || release.some((segment) => !Number.isInteger(segment) || segment < 0)) {
    return null;
  }

  const prerelease = prereleasePart
    .split(".")
    .flatMap((segment) => {
      const trimmed = segment.trim();
      return trimmed ? [trimmed] : [];
    });

  return { release, prerelease };
}

function comparePrereleaseIdentifiers(left: string[], right: string[]): number {
  if (!left.length && !right.length) return 0;
  if (!left.length) return 1;
  if (!right.length) return -1;

  const count = Math.max(left.length, right.length);
  for (let index = 0; index < count; index += 1) {
    const leftPart = left[index];
    const rightPart = right[index];
    if (leftPart === undefined) return -1;
    if (rightPart === undefined) return 1;

    const leftNumeric = /^\d+$/.test(leftPart) ? Number(leftPart) : null;
    const rightNumeric = /^\d+$/.test(rightPart) ? Number(rightPart) : null;

    if (leftNumeric !== null && rightNumeric !== null) {
      if (leftNumeric !== rightNumeric) return leftNumeric < rightNumeric ? -1 : 1;
      continue;
    }

    if (leftNumeric !== null) return -1;
    if (rightNumeric !== null) return 1;

    const comparison = leftPart.localeCompare(rightPart);
    if (comparison !== 0) return comparison < 0 ? -1 : 1;
  }

  return 0;
}

function releasePart(value: string): number[] | null {
  return parseComparableVersion(value)?.release ?? null;
}

function normalizeStableDesktopVersion(value: string): string | null {
  const normalized = value.trim().replace(/^v/i, "");
  return /^\d+\.\d+\.\d+$/.test(normalized) ? normalized : null;
}

export function compareVersions(left: string, right: string): number | null {
  const parsedLeft = parseComparableVersion(left);
  const parsedRight = parseComparableVersion(right);
  if (!parsedLeft || !parsedRight) return null;

  const count = Math.max(parsedLeft.release.length, parsedRight.release.length);
  for (let index = 0; index < count; index += 1) {
    const leftPart = parsedLeft.release[index] ?? 0;
    const rightPart = parsedRight.release[index] ?? 0;
    if (leftPart !== rightPart) return leftPart < rightPart ? -1 : 1;
  }

  return comparePrereleaseIdentifiers(parsedLeft.prerelease, parsedRight.prerelease);
}

export function isUpdateAllowedByDesktopConfig(
  updateVersion: string,
  desktopConfig: UpdatePolicy | null | undefined,
): boolean {
  if (!Array.isArray(desktopConfig?.allowedDesktopVersions)) {
    return true;
  }

  return desktopConfig.allowedDesktopVersions.some(
    (allowedVersion) => compareVersions(updateVersion, allowedVersion) === 0,
  );
}

export function isAlphaChannelAllowedByDesktopConfig(
  desktopConfig: UpdatePolicy | null | undefined,
): boolean {
  return desktopConfig?.allowAlphaUpdates !== false;
}

export function resolveDesktopUpdateChannel(
  channel: ReleaseChannel,
  desktopConfig: UpdatePolicy | null | undefined,
): ReleaseChannel {
  return channel === "alpha" && !isAlphaChannelAllowedByDesktopConfig(desktopConfig)
    ? "stable"
    : channel;
}

function maxAllowedDesktopVersion(desktopConfig: UpdatePolicy | null | undefined): string | null {
  if (!Array.isArray(desktopConfig?.allowedDesktopVersions)) {
    return null;
  }

  let maxVersion: string | null = null;
  for (const version of desktopConfig.allowedDesktopVersions) {
    if (parseComparableVersion(version) === null) continue;
    if (maxVersion === null) {
      maxVersion = version;
      continue;
    }
    const comparison = compareVersions(version, maxVersion);
    if (comparison !== null && comparison > 0) {
      maxVersion = version;
    }
  }
  return maxVersion;
}

function isWithinOnePatchAhead(updateVersion: string, maxVersion: string): boolean {
  const directComparison = compareVersions(updateVersion, maxVersion);
  if (directComparison !== null && directComparison <= 0) {
    return true;
  }

  const updateRelease = releasePart(updateVersion);
  const maxRelease = releasePart(maxVersion);
  if (!updateRelease || !maxRelease) return false;

  const updateMajor = updateRelease[0] ?? 0;
  const updateMinor = updateRelease[1] ?? 0;
  const updatePatch = updateRelease[2] ?? 0;
  const maxMajor = maxRelease[0] ?? 0;
  const maxMinor = maxRelease[1] ?? 0;
  const maxPatch = maxRelease[2] ?? 0;

  return updateMajor === maxMajor && updateMinor === maxMinor && updatePatch <= maxPatch + 1;
}

export function isAlphaUpdateAllowed(
  updateVersion: string,
  desktopConfig: UpdatePolicy | null | undefined,
): boolean {
  if (!isAlphaChannelAllowedByDesktopConfig(desktopConfig)) return false;

  const orgMaxVersion = maxAllowedDesktopVersion(desktopConfig);
  return !orgMaxVersion || isWithinOnePatchAhead(updateVersion, orgMaxVersion);
}

function parseAppVersionMetadata(payload: unknown): AppVersionMetadata | null {
  if (!payload || typeof payload !== "object") return null;
  const text = (key: string) => {
    const value: unknown = Reflect.get(payload, key);
    return typeof value === "string" ? value.trim() : "";
  };
  const latestAppVersion = text("latestAppVersion");
  if (!latestAppVersion) return null;
  const published: unknown = Reflect.get(payload, "publishedDesktopVersions");
  const publishedDesktopVersions = Array.isArray(published)
    ? published.flatMap((version) => typeof version === "string" && version.trim() ? [version.trim()] : []) : [];
  return {
    minAppVersion: text("minAppVersion"),
    latestAppVersion,
    publishedDesktopVersions: publishedDesktopVersions.length > 0 ? publishedDesktopVersions : [latestAppVersion],
  };
}

async function readLatestAppVersion(): Promise<string | null> {
  try {
    const metadata = await readFreshAppVersionMetadata();
    return metadata.latestAppVersion;
  } catch {
    return null;
  }
}

export async function readFreshAppVersionMetadata(): Promise<AppVersionMetadata> {
  if (import.meta.env.DEV && typeof window !== "undefined" && window.__jidaiReadDesktopVersionMetadataEval) {
    return window.__jidaiReadDesktopVersionMetadataEval();
  }
  const response = await (isDesktopRuntime() ? desktopFetchViaMain : fetch)(VERSION_ADDRESS, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(VERSION_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Request failed with ${response.status}.`);
  const metadata = parseAppVersionMetadata(await response.json());
  if (!metadata) throw new Error("App version response was missing version details.");
  return metadata;
}

export type StableDesktopUpdateSelection =
  | { kind: "update"; targetVersion: string; latestPublishedVersion: string }
  | { kind: "blocked"; latestPublishedVersion: string }
  | { kind: "current"; latestPublishedVersion: string };

export function selectStableDesktopUpdate(input: {
  currentVersion: string;
  metadata: AppVersionMetadata;
  desktopConfig: UpdatePolicy | null | undefined;
}): StableDesktopUpdateSelection | null {
  const currentVersion = input.currentVersion.trim();
  if (!parseComparableVersion(currentVersion)) return null;

  const publishedVersions = [...new Set(input.metadata.publishedDesktopVersions.flatMap((version) => {
    const normalized = normalizeStableDesktopVersion(version);
    if (!normalized) return [];
    const atOrAboveMinimum = compareVersions(normalized, input.metadata.minAppVersion);
    const atOrBelowLatest = compareVersions(normalized, input.metadata.latestAppVersion);
    return atOrAboveMinimum !== null && atOrAboveMinimum >= 0 && atOrBelowLatest !== null && atOrBelowLatest <= 0
      ? [normalized]
      : [];
  }))].sort((left, right) => compareVersions(left, right) ?? 0);
  const latestPublishedVersion = publishedVersions.at(-1);
  if (!latestPublishedVersion) return null;

  const restrictedVersions = Array.isArray(input.desktopConfig?.allowedDesktopVersions)
    ? input.desktopConfig.allowedDesktopVersions
    : null;
  const approvedPublishedVersions = restrictedVersions === null
    ? publishedVersions
    : publishedVersions.filter((publishedVersion) =>
        restrictedVersions.some((allowedVersion) => compareVersions(publishedVersion, allowedVersion) === 0),
      );
  const targetVersion = approvedPublishedVersions
    .filter((version) => compareVersions(version, currentVersion) === 1)
    .at(-1);

  if (targetVersion) {
    return { kind: "update", targetVersion, latestPublishedVersion };
  }

  if (compareVersions(latestPublishedVersion, currentVersion) === 1 && restrictedVersions !== null) {
    return { kind: "blocked", latestPublishedVersion };
  }

  return { kind: "current", latestPublishedVersion };
}

export async function resolveFreshStableDesktopUpdate(input: {
  currentVersion: string;
  refreshDesktopConfig: () => Promise<UpdatePolicy>;
  readMetadata?: () => Promise<AppVersionMetadata>;
}): Promise<StableDesktopUpdateSelection | null> {
  const [desktopConfig, metadata] = await Promise.all([
    input.refreshDesktopConfig(),
    (input.readMetadata ?? readFreshAppVersionMetadata)(),
  ]);
  return selectStableDesktopUpdate({
    currentVersion: input.currentVersion,
    metadata,
    desktopConfig,
  });
}

export async function resolveAutomaticStableDesktopUpdate(input: {
  currentVersion: string;
  latestVersion: string;
  desktopConfig: UpdatePolicy | null | undefined;
  readMetadata?: () => Promise<AppVersionMetadata>;
}): Promise<string | null> {
  if (!Array.isArray(input.desktopConfig?.allowedDesktopVersions)) return null;
  if (isUpdateAllowedByDesktopConfig(input.latestVersion, input.desktopConfig)) return null;

  try {
    const metadata = await (input.readMetadata ?? readFreshAppVersionMetadata)();
    const selection = selectStableDesktopUpdate({
      currentVersion: input.currentVersion,
      metadata,
      desktopConfig: input.desktopConfig,
    });
    return selection?.kind === "update" ? selection.targetVersion : null;
  } catch {
    return null;
  }
}

export async function isUpdateSupportedByDen(updateVersion: string): Promise<boolean> {
  const latestAppVersion = await readLatestAppVersion();
  if (!latestAppVersion) return false;
  const comparison = compareVersions(updateVersion, latestAppVersion);
  return comparison !== null && comparison <= 0;
}

export async function isUpdateAllowed(
  updateVersion: string,
  desktopConfig: UpdatePolicy | null | undefined,
): Promise<boolean> {
  if (!isUpdateAllowedByDesktopConfig(updateVersion, desktopConfig)) {
    return false;
  }
  return isUpdateSupportedByDen(updateVersion);
}
