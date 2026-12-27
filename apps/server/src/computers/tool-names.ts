import { SANDBOX_TOOL_NAMES, type SandboxToolName } from "../sandbox-tool-host.js";

export const computersSandboxConflict = "This chat can't run on another computer while Jidai Sandbox is on. It can be turned off in Settings > Permissions, unless the organization requires it.";
export const localComputerTools = new Set([
  "patch", "jidai_session_move", "jidai_worktree_create", "jidai_worktree_list", "jidai_worktree_remove",
  "jidai_drive_upload", "jidai_gmail_draft", "jidai_outlook_draft", "jidai_slack_upload",
  "drive_pull_file", "drive_file_status", "drive_push_file",
]);
export function routedComputerTool(name: string): SandboxToolName | undefined {
  return SANDBOX_TOOL_NAMES.find(tool => name === tool);
}

