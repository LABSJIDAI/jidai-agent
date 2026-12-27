import { stopTaskRecovery } from "./task-recovery.js";
import { resolveServerConfig, type CliArgs } from "./config.js";
import { startServer } from "./server.js";
import { ensureLocalWorkspaceFiles } from "./workspace-init.js";
import { migrateJidaiCloudMcpRuntimeConfig } from "./cloud-mcp-health.js";
import { migrateWorkspaceRuntimeConfigToEngineGlobal } from "./runtime-engine-config-store.js";
import type { LocalManagedMcpVaultKeyProvider, ServerConfig } from "./types.js";

export type EmbeddedServerOptions = CliArgs & {
  desktopWorkspaceMcpApps?: boolean;
  localManagedMcpVaultKey?: LocalManagedMcpVaultKeyProvider;
  driveFileApproval?: ServerConfig["driveFileApproval"];
  trustedDenOrigin?: string;
  onDesktopUpdateModeAnswered?: ServerConfig["onDesktopUpdateModeAnswered"];
  engineSystemProxyEnv?: ServerConfig["engineSystemProxyEnv"];
  freshInstallEngine?: ServerConfig["freshInstallEngine"];
  engineAutoUpgrade?: boolean;
};

export type EmbeddedServerHandle = {
  port: number;
  url: string;
  config: ServerConfig;
  stop: () => Promise<void>;
};

export async function startEmbeddedServer(options: EmbeddedServerOptions): Promise<EmbeddedServerHandle> {
  const config = await resolveServerConfig(options);
  config.localManagedMcpVaultKey = options.localManagedMcpVaultKey;
  config.desktopWorkspaceMcpApps = options.desktopWorkspaceMcpApps;
  config.driveFileApproval = options.driveFileApproval;
  config.trustedDenOrigin = options.trustedDenOrigin;
  config.onDesktopUpdateModeAnswered = options.onDesktopUpdateModeAnswered;
  config.engineSystemProxyEnv = options.engineSystemProxyEnv;
  config.freshInstallEngine = options.freshInstallEngine;
  if (options.engineAutoUpgrade !== undefined) {
    config.engineAutoUpgrade = options.engineAutoUpgrade;
  }

  let server: Awaited<ReturnType<typeof startServer>> | null = null;
  let stopPromise: Promise<void> | null = null;

  const releaseResources = async (): Promise<void> => {
    const errors: unknown[] = [];
    try { await stopTaskRecovery(config); } catch (error) { errors.push(error); }

    const httpServer = server;
    server = null;
    if (httpServer) {
      try {
        await httpServer.stop();
      } catch (error) {
        errors.push(error);
      }
    }

    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) {
      throw new AggregateError(errors, "Failed to stop embedded Jidai server");
    }
  };

  const stop = (): Promise<void> => {
    stopPromise ??= releaseResources();
    return stopPromise;
  };

  const duringStartup = async <T>(operation: () => Promise<T>): Promise<T> => {
    try {
      return await operation();
    } catch (startupError) {
      try {
        await stop();
      } catch (cleanupError) {
        throw new AggregateError(
          [startupError, cleanupError],
          "Embedded Jidai server startup failed and cleanup was incomplete",
        );
      }
      throw startupError;
    }
  };

  if (!config.readOnly) {
    await ensureLocalWorkspaceFiles(config.workspaces);
    await migrateJidaiCloudMcpRuntimeConfig(config);
    await migrateWorkspaceRuntimeConfigToEngineGlobal(config);
  }

  server = await duringStartup(() => startServer(config));
  config.port = server.port;
  return {
    port: server.port,
    url: `http://${config.host === "0.0.0.0" ? "127.0.0.1" : config.host}:${server.port}`,
    config,
    stop,
  };
}
