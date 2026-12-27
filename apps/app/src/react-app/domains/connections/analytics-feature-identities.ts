import { getMcpServerName, isBuiltInJidaiExtension, MCP_QUICK_CONNECT, type McpDirectoryInfo } from "../../../app/constants";
import type { ConnectorAnalyticsIdentity } from "@jidai/product-analytics";

export function connectorAnalyticsIdentity(entry: McpDirectoryInfo): ConnectorAnalyticsIdentity {
  const catalog = MCP_QUICK_CONNECT.find((candidate) => candidate === entry && isBuiltInJidaiExtension(candidate));
  return catalog ? { connector_kind: "catalog", connector_id: catalog.id ?? getMcpServerName(catalog) } : { connector_kind: "custom" };
}
