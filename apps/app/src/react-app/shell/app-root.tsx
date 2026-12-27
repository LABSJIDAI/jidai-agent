/** @jsxImportSource react */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";

import { UnassignedDraftContext } from "../domains/session/chat/unassigned-draft";
import { captureAnalyticsEvent, initAnalytics } from "../../app/lib/analytics";
import { evalRelaunchDesktopApp } from "../../app/lib/desktop";
import { isDesktopRuntime } from "../../app/lib/runtime-env";
import { ComputerBridge } from "../domains/session/computer/computer-store";
import { NewProvidersListener } from "./new-providers-listener";
import { LowStorageNotifier } from "./low-storage-notifier";
import { useDesktopFontZoomBehavior } from "./font-zoom";
import { LoadingOverlay } from "./loading-overlay";
import { useVisualViewportInset } from "../../hooks/use-visual-viewport-inset";
import { DevProfiler, DevProfilerOverlay } from "./dev-profiler";
import { ReactRenderWatchdogOverlay } from "./react-render-watchdog-overlay";
import { EngineSwitchOverlay } from "./engine-switch";
import { useEngineRouting } from "./use-engine-routing";
import { AppMenuProvider } from "./app-menu";
import {
  JidaiControlProvider,
  JidaiRouteControlActions,
  useControlAction,
  type JidaiControlAction,
} from "./control/control-provider";
import { JidaiContextPublisher } from "./jidai-context-publisher";
import { SessionRoute } from "./session-route";
import { DesktopUpdaterProvider } from "../domains/settings/state/desktop-updater-provider";
import { SettingsRoute } from "./settings-route";
import { AppProviders } from "./providers";
import { WelcomeRoute } from "./welcome-route";

function EvalControlActions() {
  const relaunchAction = useMemo<JidaiControlAction | null>(() => {
    if (!import.meta.env.DEV) return null;
    return {
      id: "eval.app.relaunch",
      label: "Relaunch app for eval",
      description: "Dev-only eval hook that relaunches the Electron app.",
      sideEffect: "mutation",
      execute: () => evalRelaunchDesktopApp(),
    };
  }, []);
  useControlAction(relaunchAction);

  const [renderThrow, setRenderThrow] = useState<string | null>(null);
  const renderThrowAction = useMemo<JidaiControlAction | null>(() => {
    if (!import.meta.env.DEV) return null;
    return {
      id: "eval.app.render_throw",
      label: "Throw during render for eval",
      description: "Dev-only eval hook that throws during React render so the app-level recovery screen can be exercised.",
      sideEffect: "mutation",
      requiresArgs: true,
      args: [{ name: "message", type: "string", required: true, description: "Error message to throw." }],
      execute: (args) => {
        if (typeof args !== "object" || args === null || !("message" in args) || typeof args.message !== "string") {
          return { ok: false, error: "message is required" };
        }
        setRenderThrow(args.message);
        return undefined;
      },
    };
  }, []);
  useControlAction(renderThrowAction);
  if (renderThrow) throw new Error(renderThrow);

  return null;
}

let appOpenedCaptured = false;

function AppControls({ children }: { children: ReactNode }) {
  return (
    <JidaiControlProvider>
      <JidaiRouteControlActions />
      <JidaiContextPublisher />
      <EvalControlActions />
      {children}
    </JidaiControlProvider>
  );
}

function DesktopStartRoute() {
  const location = useLocation();
  const startup = isDesktopRuntime() && location.key === "default" && !location.search && !location.hash;
  return <Navigate to="/session" replace state={startup ? { desktopStartup: true } : undefined} />;
}

export function AppRoot() {
  return <AppProviders><AppViewport /></AppProviders>;
}

function AppViewport() {
  useDesktopFontZoomBehavior();
  useVisualViewportInset();
  useEngineRouting();
  const [unassignedDraftKey] = useState(() => "pending:" + crypto.randomUUID());

  useEffect(() => {
    if (appOpenedCaptured) return;
    appOpenedCaptured = true;
    initAnalytics();
    captureAnalyticsEvent("app_opened", {});
  }, []);

  return (
    <>
      <DevProfiler id="AppRoot">
        <DesktopUpdaterProvider>
        <AppMenuProvider>
          <AppControls>
            <UnassignedDraftContext.Provider value={unassignedDraftKey}>
              {isDesktopRuntime() && <ComputerBridge />}
              <Routes>
                <Route
                  path="/welcome"
                  element={
                    <DevProfiler id="WelcomeRoute">
                      {isDesktopRuntime() ? <Navigate to="/session" replace /> : <WelcomeRoute />}
                    </DevProfiler>
                  }
                />
                <Route
                  path="/session"
                  element={
                    <DevProfiler id="SessionRoute">
                      <SessionRoute />
                    </DevProfiler>
                  }
                />
                <Route
                  path="/session/:sessionId"
                  element={
                    <DevProfiler id="SessionRoute">
                      <SessionRoute />
                    </DevProfiler>
                  }
                />
                <Route
                  path="/workspace/:workspaceId/session"
                  element={
                    <DevProfiler id="SessionRoute">
                      <SessionRoute />
                    </DevProfiler>
                  }
                />
                <Route
                  path="/workspace/:workspaceId/session/:sessionId"
                  element={
                    <DevProfiler id="SessionRoute">
                      <SessionRoute />
                    </DevProfiler>
                  }
                />
                <Route path="/activity" element={<DevProfiler id="ActivityRoute"><SessionRoute /></DevProfiler>} />
                <Route
                  path="/workspace/:workspaceId/extensions/*"
                  element={
                    <DevProfiler id="SessionRoute">
                      <SessionRoute />
                    </DevProfiler>
                  }
                />
                <Route
                  path="/extensions/*"
                  element={
                    <DevProfiler id="SessionRoute">
                      <SessionRoute />
                    </DevProfiler>
                  }
                />
                <Route
                  path="/workspace/:workspaceId/settings/*"
                  element={
                    <DevProfiler id="SettingsRoute">
                      <SettingsRoute />
                    </DevProfiler>
                  }
                />
                <Route
                  path="/settings/*"
                  element={
                    <DevProfiler id="SettingsRoute">
                      <SettingsRoute />
                    </DevProfiler>
                  }
                />
                <Route path="/" element={<DesktopStartRoute />} />
                <Route path="*" element={<Navigate to="/session" replace />} />
              </Routes>
              <LoadingOverlay />
              <EngineSwitchOverlay />
            </UnassignedDraftContext.Provider>
          </AppControls>
        </AppMenuProvider>
        </DesktopUpdaterProvider>
      </DevProfiler>
      <NewProvidersListener />
      <LowStorageNotifier />
      <DevProfilerOverlay />
      <ReactRenderWatchdogOverlay />
    </>
  );
}
