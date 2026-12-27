import { getMcpServerName, type McpDirectoryInfo } from "../../../app/constants";

/** The name our own service had. An earlier copy may still have it in a file. */
const CLOUD_MCP_SERVER_NAME = "jidai-cloud";

export function conflictsWithJidaiConnect(
  entry: Pick<McpDirectoryInfo, "id" | "name" | "serverName" | "managedBy">,
): boolean {
  const serverName = entry.id ?? getMcpServerName({
    ...entry,
    description: "",
    oauth: false,
  });
  return serverName === CLOUD_MCP_SERVER_NAME;
}
