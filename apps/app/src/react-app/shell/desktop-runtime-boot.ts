/** @jsxImportSource react */
import { useEffect } from "react";

import {
  engineInfo,
  engineStart,
  jidaiServerInfo,
  jidaiServerRestart,
  resolveWorkspaceListSelectedId,
  runtimeBootstrap,
  workspaceBootstrap,
  workspaceSetRuntimeActive,
  workspaceSetSelected,
  type EngineInfo,
  type JidaiServerInfo,
  type WorkspaceInfo,
  type WorkspaceList,
} from "../../app/lib/desktop";
import { ingestMigrationSnapshotOnElectronBoot } from "../../app/lib/migration";
import {
  hydrateJidaiServerSettingsFromEnv,
  writeJidaiServerSettings,
} from "../../app/lib/jidai-server";
import { isDesktopRuntime, isElectronRuntime, safeStringify } from "../../app/utils";
import { useServer } from "../kernel/server-provider";
import { updateAnalytics } from "../../app/lib/analytics";
import { useBootState, type StartupFailureReason } from "./boot-state";

let BOOT_STARTED = false;

type BootJidaiServerInfo = {
  running?: boolean | null;
  baseUrl?: string | null;
  ownerToken?: string | null;
  clientToken?: string | null;
  hostToken?: string | null;
  port?: number | null;
};

function isJidaiServerInfoLike(info: unknown): info is BootJidaiServerInfo {
  return typeof info === "object" && info !== null;
}

function isJidaiServerReady(info?: BootJidaiServerInfo) {
  return Boolean(
    info?.running === true &&
      info.baseUrl?.trim() &&
      (info.ownerToken?.trim() || info.clientToken?.trim()),
  );
}

export function useDesktopRuntimeBoot() {
  const { setPhase, setError, markReady } = useBootState();
  const { setActive } = useServer();

  useEffect(() => {
    if (!isDesktopRuntime()) {
      markReady();
      return;
    }
    if (BOOT_STARTED) return;
    BOOT_STARTED = true;
    void window.__JIDAI_ELECTRON__?.updater?.getChannel?.()
      .then((state) => updateAnalytics.launched(state.currentVersion, state))
      .catch(() => undefined);

    void (async () => {
      let failureReason: StartupFailureReason = "bootstrap_failed";
      let slowStart: number | undefined;
      try {
        const evalFatalFailure = window.__JIDAI_ELECTRON__?.meta?.evalFatalBootstrapFailure;
        if (evalFatalFailure) throw new Error(evalFatalFailure);
        if (isElectronRuntime()) {
          failureReason = "migration_failed";
          const hydrated = await ingestMigrationSnapshotOnElectronBoot();
          if (hydrated > 0) {
            // eslint-disable-next-line no-console -- valuable one-time signal
            console.info(`[migration] hydrated ${hydrated} localStorage keys from Tauri snapshot`);
          }
        }
        failureReason = "server_settings_failed";
        hydrateJidaiServerSettingsFromEnv();

        const publishJidaiServerInfo = (serverInfo: BootJidaiServerInfo | null | undefined) => {
          if (!serverInfo?.baseUrl) return;
          failureReason = "server_settings_failed";
          writeJidaiServerSettings({
            urlOverride: serverInfo.baseUrl,
            token:
              serverInfo.ownerToken?.trim() ||
              serverInfo.clientToken?.trim() ||
              undefined,
            hostToken: serverInfo.hostToken?.trim() || undefined,
            portOverride: serverInfo.port ?? undefined,
          });
          try {
            window.dispatchEvent(new CustomEvent("jidai-server-settings-changed"));
          } catch {
          }
        };

        const startServerWithoutDesktopWorkspace = async () => {
          failureReason = "server_start_failed";
          const running = await jidaiServerInfo().catch(() => null);
          if (isJidaiServerInfoLike(running) && isJidaiServerReady(running)) {
            publishJidaiServerInfo(running);
            await window.__JIDAI_ELECTRON__?.recovery?.recordHealthy?.().catch(() => undefined);
            markReady();
            return;
          }
          setPhase("starting-engine", "Starting Jidai server");
          const serverInfo = await jidaiServerRestart({ diagnosticsCause: "startup-recovery" }).catch((error) => {
            console.warn("[desktop-boot] jidaiServerRestart failed:", error);
            return null;
          });
          if (!isJidaiServerInfoLike(serverInfo) || !isJidaiServerReady(serverInfo)) {
            setError("Jidai server did not finish starting. Please restart Jidai.", "server_start_failed");
            return;
          }
          publishJidaiServerInfo(serverInfo);
          await window.__JIDAI_ELECTRON__?.recovery?.recordHealthy?.().catch(() => undefined);
          markReady();
        };

        failureReason = "workspace_bootstrap_failed";
        setPhase("bootstrapping-workspaces");
        const list = await workspaceBootstrap().catch(() => null) as WorkspaceList | null;
        if (!list) {
          await startServerWithoutDesktopWorkspace();
          return;
        }

        const selectedId = resolveWorkspaceListSelectedId(list);
        const workspace = selectedId
          ? list.workspaces.find((w) => w.id === selectedId)
          : undefined;
        if (!workspace) {
          await startServerWithoutDesktopWorkspace();
          return;
        }

        const workspaceRoot = workspace.path?.trim();
        if (!workspaceRoot) {
          await startServerWithoutDesktopWorkspace();
          return;
        }

        if (isElectronRuntime()) {
          setPhase("starting-engine", "Starting your folder");
          failureReason = "runtime_bootstrap_failed";
          slowStart = window.setTimeout(() => {
            setPhase("starting-engine", "Still starting your folder. You can leave this window open.");
          }, 15_000);
          const boot = (await runtimeBootstrap().catch((error) => ({
            ok: false,
            error: error instanceof Error ? error.message : safeStringify(error),
          }))) as {
            ok?: boolean;
            skipped?: boolean;
            error?: string;
            failureReason?: "workspace_bootstrap_failed" | "engine_start_failed" | "server_start_failed";
            engine?: { baseUrl?: string | null };
            jidaiServer?: BootJidaiServerInfo;
          };

          if (boot.ok === false) {
            const step = boot.failureReason;
            setError(boot.error || "Failed to start Jidai runtime",
              step === "workspace_bootstrap_failed" || step === "engine_start_failed" || step === "server_start_failed" ? step : failureReason);
            return;
          }

          if (!boot.skipped && !isJidaiServerReady(boot.jidaiServer)) {
            setError("Jidai server did not finish starting. Please restart Jidai.", "server_start_failed");
            return;
          }

          failureReason = "workspace_activation_failed";
          if (boot.engine?.baseUrl) {
            setActive(boot.engine.baseUrl);
          }
          publishJidaiServerInfo(boot.jidaiServer);
          await window.__JIDAI_ELECTRON__?.recovery?.recordHealthy?.().catch(() => undefined);
          markReady();
          return;
        }

        try {
          const engine = await engineInfo() as EngineInfo | null;
          if (engine?.running && engine.baseUrl) {
            setActive(engine.baseUrl);
            const fresh = await jidaiServerInfo().catch(() => null) as JidaiServerInfo | null;
            if (fresh?.baseUrl) {
              writeJidaiServerSettings({
                urlOverride: fresh.baseUrl,
                token:
                  fresh.ownerToken?.trim() ||
                  fresh.clientToken?.trim() ||
                  undefined,
                hostToken: fresh.hostToken?.trim() || undefined,
                portOverride: fresh.port ?? undefined,
              });
              try {
                window.dispatchEvent(
                  new CustomEvent("jidai-server-settings-changed"),
                );
              } catch {
              }
            }
            markReady();
            return;
          }
        } catch {
        }

        const localPaths = list.workspaces.flatMap((entry: WorkspaceInfo) => {
          const path = entry.path?.trim() ?? "";
          return path ? [path] : [];
        });
        const workspacePathsFor = (root: string) => {
          const paths = [root];
          const pathSet = new Set(paths);
          for (const path of localPaths) {
            if (pathSet.has(path)) continue;
            paths.push(path);
            pathSet.add(path);
          }
          return paths;
        };

        setPhase("starting-engine", "Starting your folder");
        failureReason = "engine_start_failed";
        let engineStartResult = await engineStart(workspaceRoot, {
          runtime: "direct",
          workspacePaths: workspacePathsFor(workspaceRoot),
        }).catch((error) => {
          console.warn("[desktop-boot] engineStart failed:", error);
          return null;
        }) as EngineInfo | null;

        if (!engineStartResult) {
          const fallback = list.workspaces.find((entry) => {
            const path = entry.path?.trim() ?? "";
            return path && path !== workspaceRoot;
          });
          const fallbackRoot = fallback?.path?.trim() ?? "";
          if (fallback && fallbackRoot) {
            console.warn("[desktop-boot] selected workspace failed; trying fallback workspace", {
              selectedWorkspaceId: workspace.id,
              fallbackWorkspaceId: fallback.id,
            });
            setPhase("starting-engine", "Starting another folder");
            engineStartResult = await engineStart(fallbackRoot, {
              runtime: "direct",
              workspacePaths: workspacePathsFor(fallbackRoot).filter((path) => path !== workspaceRoot),
                }).catch((error) => {
              console.warn("[desktop-boot] fallback engineStart failed:", error);
              setError(error instanceof Error ? error.message : safeStringify(error), "engine_start_failed");
              return null;
            }) as EngineInfo | null;
            if (engineStartResult) {
              void workspaceSetSelected(fallback.id).catch(() => undefined);
              void workspaceSetRuntimeActive(fallback.id).catch(() => undefined);
            }
          } else {
            setError("Failed to start the selected folder.", "engine_start_failed");
          }
        }

        if (engineStartResult) {
          failureReason = "workspace_activation_failed";
          if (engineStartResult.baseUrl) {
            setActive(engineStartResult.baseUrl);
          }
          try {
            const freshInfo = await jidaiServerInfo() as JidaiServerInfo | null;
            if (freshInfo?.baseUrl) {
              writeJidaiServerSettings({
                urlOverride: freshInfo.baseUrl,
                token:
                  freshInfo.ownerToken?.trim() ||
                  freshInfo.clientToken?.trim() ||
                  undefined,
                hostToken: freshInfo.hostToken?.trim() || undefined,
                portOverride: freshInfo.port ?? undefined,
              });
              try {
                window.dispatchEvent(new CustomEvent("jidai-server-settings-changed"));
              } catch {
              }
            }
          } catch (error) {
            console.warn("[desktop-boot] post-engineStart jidaiServerInfo failed:", error);
          }
        }

        markReady();
      } catch (error) {
        console.warn("[desktop-boot] fatal:", error);
        setError(error instanceof Error ? error.message : safeStringify(error), failureReason);
      } finally {
        window.clearTimeout(slowStart);
      }
    })();
  }, [markReady, setActive, setError, setPhase]);
}

export function DesktopRuntimeBoot(): null {
  useDesktopRuntimeBoot();
  return null;
}
