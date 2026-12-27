/**
 * Shared wire contract for workspace records.
 *
 * Producers:
 * - jidai-server (apps/server): `GET /workspaces` and friends — emits plain
 *   optionals (never null) plus the `engine*` engine credential fields.
 * - desktop Electron IPC bridge (apps/desktop main.mjs): emits explicit nulls
 *   and the desktop-managed `jidaiClientToken`/`jidaiHostToken`.
 *
 * Consumers (apps/app) must treat every optional field as possibly absent,
 * undefined, or null. Producer-side types assert assignability against this
 * shape (see apps/server/src/types.ts) so drift fails typecheck instead of
 * surfacing as runtime undefined-field bugs.
 */
export type WorkspaceKind = "local";

export type WorkspaceWire = {
  id: string;
  name: string;
  path: string;
  preset: string;
  workspaceType: WorkspaceKind;
  chatHome?: boolean;
  firstLaunchChatHome?: boolean;
  baseUrl?: string | null;
  directory?: string | null;
  displayName?: string | null;
  sandboxBackend?: string | null;
  sandboxRunId?: string | null;
  sandboxContainerName?: string | null;
  engineUsername?: string | null;
  enginePassword?: string | null;
  engine?: {
    baseUrl?: string;
    directory?: string;
    username?: string;
    password?: string;
  } | null;
};
