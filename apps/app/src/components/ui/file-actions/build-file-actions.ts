import type { FileActionOs } from "./types";

export function revealFileLabel(os: FileActionOs) {
  if (os === "macos") return "file_actions.reveal_finder";
  if (os === "windows") return "file_actions.reveal_explorer";
  return "file_actions.reveal_file_manager";
}
