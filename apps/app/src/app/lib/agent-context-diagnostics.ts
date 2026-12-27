import {
  agentContextDiagnosticsReportSchema,
  type AgentContextDiagnosticsReport,
  type AgentContextDiagnosticsRequest,
} from "@jidai/types/agent-context-diagnostics";

/** There is no organisation whose connections could be reported along. */
export const AGENT_CONTEXT_REQUEST: AgentContextDiagnosticsRequest = {
  organizationConnectionsProbe: { status: "skipped", code: "signed_out", totalCount: 0, truncated: false },
  organizationConnections: [],
};

export function serializeAgentContextDiagnosticsReport(report: AgentContextDiagnosticsReport) {
  const sanitized = agentContextDiagnosticsReportSchema.parse(report);
  return JSON.stringify(sanitized, null, 2);
}
