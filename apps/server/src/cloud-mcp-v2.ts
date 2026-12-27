import type { CloudMcpNativeEngineResolver } from "./cloud-mcp-health.js";
import type { EngineV2Preview } from "./engine-v2-preview.js";
import { ENGINE_RELEASE } from "./engine-release.js";

export function createNativeCloudMcpResolver(preview: Pick<EngineV2Preview, "status" | "connection">): CloudMcpNativeEngineResolver {
  return (workspace) => {
    if (!preview.status().chatRouting) return undefined;
    const connection = preview.connection();
    return {
      version: ENGINE_RELEASE,
      request: async (path, directory, method = "GET") => {
        if (!connection) throw new Error("The engine is not running. Reconnect before checking Jidai Connect.");
        const url = new URL(path, connection.url);
        if (directory) url.searchParams.set("location[directory]", directory);
        const response = await fetch(url, {
          method,
          headers: { Authorization: `Basic ${Buffer.from(`${connection.username}:${connection.password}`).toString("base64")}` },
          signal: AbortSignal.timeout(method === "POST" ? 30_000 : 5_000),
        });
        if (!response.ok) throw new Error(`The engine ${path} returned ${response.status}`);
        return response.status === 204 ? undefined : response.json();
      },
    };
  };
}

