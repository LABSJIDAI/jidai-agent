import { expect, test } from "bun:test"
import type { DynamicToolUIPart } from "ai"
import { resolveConnectorToolIdentity, type ConnectorToolIdentity } from "../src/react-app/kernel/connector-tool-identity"

/**
 * Jidai Connect can list every connection action as its own tool
 * (`jidai-cloud_linear_list_issues`) instead of one execute_capability
 * tool. The chat must still name the connector, draw its connection card and
 * follow tasks started on another computer.
 */

function call(toolName: string, input: unknown, output: unknown = "{}"): DynamicToolUIPart {
  return { type: "dynamic-tool", toolCallId: "call_1", toolName, input, state: "output-available", output }
}

function identity(id: string, name: string, connectionId: string | null = null): ConnectorToolIdentity {
  return { id, name, iconUrl: null, serviceUrl: null, toolNamespace: connectionId ? null : name.toLowerCase(), connectionId }
}

const identities = [
  identity("native:google-workspace", "Google Workspace"),
  identity("catalog:linear", "Linear"),
  identity("connection:emc_linear", "Linear", "emc_linear"),
  identity("connection:emc_google", "Google", "emc_google"),
  identity("connection:emc_den", "Den", "emc_den"),
]

test("a per-action Connect tool is attributed to the connection Connect named it after", () => {
  expect(resolveConnectorToolIdentity(call("jidai-cloud_linear_list_issues", {}), identities)?.id).toBe("connection:emc_linear")
  // A second connection of the same name is numbered by Connect.
  expect(resolveConnectorToolIdentity(call("jidai-cloud_linear_2_list_issues", {}), identities)?.id).toBe("connection:emc_linear")
  // The longest matching name owns the tool: "google_workspace_…" is not the "Google" connection's.
  expect(resolveConnectorToolIdentity(
    call("jidai-cloud_google_workspace_getCapabilitiesGoogleWorkspaceCalendarEvents", {}), identities,
  )?.id).toBe("native:google-workspace")
  expect(resolveConnectorToolIdentity(call("jidai-cloud_connection_status", { connection: "linear" }), identities)?.id).toBe("connection:emc_linear")
  expect(resolveConnectorToolIdentity(call("jidai-cloud_connection_status", { connection: "linear_2" }), identities)?.id).toBe("connection:emc_linear")
})

test("Jidai's own tools are never attributed to a connection", () => {
  for (const toolName of [
    "jidai-cloud_den_postMcpConnectionsCredentialPrompt",
    "jidai-cloud_search_capabilities",
    "jidai-cloud_list_skills",
    "jidai-cloud_remote-session_create",
    "jidai-cloud_run-workflow_stripe_mrr_report",
  ]) expect(resolveConnectorToolIdentity(call(toolName, {}), identities)).toBeNull()
  expect(resolveConnectorToolIdentity(call("jidai-cloud_connection_status", { connection: "notion" }), identities)).toBeNull()
})
