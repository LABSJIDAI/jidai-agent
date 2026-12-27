import * as React from "react";

import type { JidaiServerClient } from "@/app/lib/jidai-server";
import type { Client } from "@/app/types";

type WorkspaceContextValue = {
  client: Client | null;
  engineUrl: string;
  jidaiServerClient: JidaiServerClient | null;
  workspaceId: string;
  selectedWorkspaceRoot: string;
};

const WorkspaceContext = React.createContext<WorkspaceContextValue | null>(null);

type WorkspaceProviderProps = {
  client: Client | null;
  engineUrl?: string;
  jidaiServerClient?: JidaiServerClient | null;
  workspaceId?: string;
  selectedWorkspaceRoot: string;
  children: React.ReactNode;
};

export function WorkspaceProvider({
  client,
  engineUrl = "",
  jidaiServerClient = null,
  workspaceId = "",
  selectedWorkspaceRoot,
  children,
}: WorkspaceProviderProps) {
  const value = React.useMemo(
    () => ({ client, engineUrl, jidaiServerClient, workspaceId, selectedWorkspaceRoot }),
    [client, engineUrl, jidaiServerClient, workspaceId, selectedWorkspaceRoot],
  );

  return React.createElement(WorkspaceContext.Provider, { value }, children);
}

export function useWorkspaceMaybe() {
  return React.use(WorkspaceContext);
}

export function useWorkspace() {
  const context = React.use(WorkspaceContext);

  if (!context) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider");
  }

  return context;
}
