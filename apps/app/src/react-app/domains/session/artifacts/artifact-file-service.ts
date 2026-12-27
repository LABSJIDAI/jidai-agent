import type { JidaiServerClient } from "@/app/lib/jidai-server";

export type ArtifactFileLister = Pick<JidaiServerClient, "listWorkspaceFiles">;

export type ArtifactFileService =
  & Pick<JidaiServerClient, "readWorkspaceFile" | "downloadWorkspaceFile" | "writeWorkspaceFile" | "writeWorkspaceBinaryFile">
  & Partial<ArtifactFileLister>;

export function listsFiles(service: ArtifactFileService): service is ArtifactFileService & ArtifactFileLister {
  return typeof service.listWorkspaceFiles === "function";
}
