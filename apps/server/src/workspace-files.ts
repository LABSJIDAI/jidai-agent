import { join } from "node:path";
import { resolveWorkspaceEngineConfigPath } from "@jidai/paths";

export function engineConfigPath(workspaceRoot: string): string {
  return resolveWorkspaceEngineConfigPath(workspaceRoot);
}

export function jidaiConfigPath(workspaceRoot: string): string {
  return join(workspaceRoot, ".jidai-code", "jidai.json");
}
