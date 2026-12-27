/** @jsxImportSource react */
import * as React from "react";
import ReactDOM from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, HashRouter } from "react-router";

import { TooltipProvider } from "@/components/ui/tooltip";
import { bootstrapTheme } from "./app/theme";
import { isDesktopRuntime } from "./app/utils";
import { getReactQueryClient } from "./react-app/infra/query-client";
import {
  createDefaultPlatform,
  PlatformProvider,
} from "./react-app/kernel/platform";
import { AppErrorBoundary } from "./react-app/shell/app-error-boundary";
import { AppRoot } from "./react-app/shell/app-root";
import { setWebNotificationHandler } from "./react-app/shell/desktop-notifications";
import { StartupApp, StartupScreen } from "./react-app/shell/startup-screen";
import "./app/index.css";
import "./brand/brand.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Root element not found");
}

const startup = Promise.resolve().then(() => {
  bootstrapTheme();
  const platform = createDefaultPlatform();
  setWebNotificationHandler(platform.notify);
  const queryClient = getReactQueryClient();
  const Router = isDesktopRuntime() ? HashRouter : BrowserRouter;

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <PlatformProvider value={platform}>
          <Router>
            <AppRoot />
          </Router>
        </PlatformProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
});

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <React.Suspense fallback={<StartupScreen />}>
        <StartupApp startup={startup} />
      </React.Suspense>
    </AppErrorBoundary>
  </React.StrictMode>,
);
