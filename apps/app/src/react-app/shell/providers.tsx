/** @jsxImportSource react */
import { useEffect, type ReactNode } from "react";

import { Toaster } from "@/components/ui/sonner";

import { hydrateJidaiServerSettingsFromEnv } from "@/app/lib/jidai-server";
import { isDesktopRuntime } from "@/app/utils";
import { MCP_QUICK_CONNECT } from "@/app/constants";
import { isJidaiExtensionEnabled, JIDAI_EXTENSION_STATE_CHANGED } from "@/react-app/domains/settings/extension-state";
import { GlobalQueueDrainerBridge } from "@/react-app/domains/session/sync/global-queue-drainer-bridge";
import { LocalProvider } from "@/react-app/kernel/local-provider";
import { KeepAwakeBridge } from "@/react-app/domains/session/status/keep-awake-bridge";
import { ServerProvider } from "@/react-app/kernel/server-provider";
import { ArchitectureMismatchGate } from "./architecture-mismatch-gate";
import { BootStateProvider } from "./boot-state";
import { DesktopRuntimeBoot } from "./desktop-runtime-boot";
import { startDebugLogger, stopDebugLogger } from "./debug-logger";
import { resolveJidaiConnection } from "./jidai-connection";
import { ReloadCoordinatorProvider } from "./reload-coordinator";
import { LinkOpenDialog } from "./link-open-dialog";
import { ShellConfigProvider } from "./shell-config";

export function resolveDefaultServerUrl(): string {
  if (isDesktopRuntime()) return "http://127.0.0.1:4096";

  const jidaiUrl =
    typeof import.meta.env?.VITE_JIDAI_URL === "string"
      ? import.meta.env.VITE_JIDAI_URL.trim()
      : "";
  if (jidaiUrl) {
    const baseUrl = jidaiUrl === "/api/jidai" && typeof window !== "undefined"
      ? new URL(jidaiUrl, window.location.origin).href
      : jidaiUrl;
    return `${baseUrl.replace(/\/+$/, "")}/engine1`;
  }

  const envUrl =
    typeof import.meta.env?.VITE_ENGINE_URL === "string"
      ? import.meta.env.VITE_ENGINE_URL.trim()
      : "";
  return envUrl || "http://127.0.0.1:4096";
}

type AppProvidersProps = {
  children: ReactNode;
};

function BrowserControlBridge() {
  // The browser then reads its rules from the local server. It takes none from the window.
  useEffect(() => { void window.__JIDAI_ELECTRON__?.browser?.setAgentPermissionRules?.([]); }, []);
  useEffect(() => {
    const sync = () => {
      const browser = MCP_QUICK_CONNECT.find((item) => item.id === "jidai-browser");
      void window.__JIDAI_ELECTRON__?.browser?.setControlEnabled?.(!!browser && isJidaiExtensionEnabled(browser));
    };
    sync();
    window.addEventListener(JIDAI_EXTENSION_STATE_CHANGED, sync);
    return () => window.removeEventListener(JIDAI_EXTENSION_STATE_CHANGED, sync);
  }, []);
  return null;
}

export function AppProviders({ children }: AppProvidersProps) {
  return (
    <BootStateProvider>
      <WorkspaceAppProviders>
        <DesktopRuntimeBoot />
        <BrowserControlBridge />
        <LocalProvider>
          <ShellConfigProvider>
            <GlobalQueueDrainerBridge />
            <KeepAwakeBridge />
            <ReloadCoordinatorProvider>{children}</ReloadCoordinatorProvider>
            <LinkOpenDialog />
          </ShellConfigProvider>
          <Toaster />
        </LocalProvider>
      </WorkspaceAppProviders>
    </BootStateProvider>
  );
}

function WorkspaceAppProviders({ children }: AppProvidersProps) {
  hydrateJidaiServerSettingsFromEnv();

  useEffect(() => {
    startDebugLogger({
      serverUrl: async () => (await resolveJidaiConnection()).normalizedBaseUrl,
    });
    return () => {
      stopDebugLogger();
    };
  }, []);

  const defaultUrl = resolveDefaultServerUrl();
  return (
    <ServerProvider defaultUrl={defaultUrl}>
      <ArchitectureMismatchGate>{children}</ArchitectureMismatchGate>
    </ServerProvider>
  );
}
