import type { WorkbenchSnapshot } from "../domains/session/chat/workbench-store";

export type FavoriteModelScope = {
  workspaceId: string;
  sessionId: string | null;
};

export function captureFavoriteModelTarget(
  workbench: Pick<WorkbenchSnapshot, "focusedPane" | "secondary">,
  scope: FavoriteModelScope,
): FavoriteModelScope | null {
  if (workbench.focusedPane === "primary") return { ...scope };
  const secondary = workbench.secondary;
  if (!secondary || secondary.workspaceId !== scope.workspaceId) return null;
  return { ...scope, sessionId: secondary.sessionId };
}

type FavoriteModelShortcutEvent = Pick<
  KeyboardEvent,
  "altKey" | "ctrlKey" | "key" | "metaKey" | "shiftKey"
>;

export const favoriteModelShortcutLabel = "Ctrl+Shift+M";

export function isFavoriteModelShortcut(event: FavoriteModelShortcutEvent) {
  return event.key.toLowerCase() === "m"
    && event.ctrlKey
    && event.shiftKey
    && !event.altKey
    && !event.metaKey;
}
