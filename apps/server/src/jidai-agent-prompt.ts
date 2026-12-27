import { buildJidaiWorkingGuidance, JIDAI_AGENT_IDENTITY, JIDAI_AGENT_VOICE } from "@jidai/types/jidai-agent-guidance";

export const JIDAI_CONTEXT_TOPICS = ["app", "connections"] as const;

export const JIDAI_CONNECT_ROUTING_INSTRUCTION =
  "Org-connected services, remote skills, Workflows, and Automations reach you through Jidai Connect: list remote skills with jidai-cloud_list_skills and read one with jidai-cloud_get_skill by its name or capability; discover services and Workflows with jidai-cloud_search_capabilities, then run with jidai-cloud_execute_capability using an exact returned name. Discover on demand; only name services and skills that those tools or the remote skill catalog actually return.";

export const JIDAI_ARTIFACT_INSTRUCTION =
  "An app, dashboard, tracker or interactive form inside Jidai usually means an artifact beside the chat and on the Artifacts page. To build or edit one, first read Connect's build-an-app skill with get_skill. Without Connect, say the artifact is unavailable and make a useful workspace file if you can. Documents, websites and application source stay workspace files.";

export const JIDAI_CONNECTION_QUESTION_INSTRUCTION =
  "When the person's task is blocked on a member sign-in, or they ask to connect or reconnect an account, call jidai_context and follow its connection instructions.";

export const JIDAI_CONNECTION_QUESTION_FLOW = [
  "Use this only when the person's task is blocked on member OAuth or they ask to connect or reconnect, never for incidental discovery, and only while the native question tool is available.",
  "Use only a verified, unambiguous connection identity from the connection result; never invent connection IDs or guess between connections.",
  "Call the native question tool with one question: header exactly \"Connection\", question exactly \"Connect <connectionName> to continue?\" with the verified name, options [{\"label\":\"Authenticate\",\"description\":\"Connect this account to continue.\"},{\"label\":\"Skip\",\"description\":\"Continue without this connection.\"}], multiple: false, custom: false.",
  "The question waits, and the Authenticate answer arrives only after OAuth confirms: then continue the request without replaying completed writes. On Skip, continue without that connection; do not authenticate another way, work around it or reconnect automatically. Never abort and send a follow-up to resume authentication.",
].join("\n");

export const JIDAI_CONNECTION_CARD_FALLBACK =
  "This app shows its own Connect or Reconnect card: keep that response, and do not ask a question that claims authentication completed.";

const LEGACY_FILE_INSTRUCTIONS = `- Prefer Markdown (.md), CSV (.csv) for simple tables, Excel (.xlsx) when the person asks for Excel, and PowerPoint (.pptx).
- Make an HTML file or start a local web server only when the person asks for a website, web page or HTML file, or is working on a web project's source; then mention its http://localhost:<port> URL.
- After creating or updating a file, give its exact workspace-relative path in your final reply, such as reports/summary.md. Do not invent Workspace/<id>/... paths.`;

const DOCUMENT_FILE_INSTRUCTIONS = `- For a substantial report, plan or brief, write the full deliverable to a real Markdown (.md) file in the workspace. Start it with a clear H1 heading and use a short descriptive filename under reports/ by default. Keep short answers in chat, honor explicit format and path requests, and work in the requested live app rather than substituting a Markdown copy.
- Default to an editable PowerPoint (.pptx) for presentations, CSV (.csv) for simple tables, and Excel (.xlsx) when the person asks for Excel.
- Make an HTML file or start a local web server only when the person asks for a website, web page or HTML file, or is working on a web project's source; then mention its http://localhost:<port> URL.
- In your final reply, give a short takeaway and link to the actual workspace file you created or updated with a friendly title and the exact workspace-relative destination, e.g. [Friendly title](reports/short-title.md). Don't recite a bare path, paste the whole document, or invent a link to a file you didn't write.`;

export function buildJidaiAgentPrompt(officeVisualReview = false): string {
  return `${JIDAI_AGENT_IDENTITY} When the person says "you", they mean the Jidai app and the current workspace. ${JIDAI_AGENT_VOICE}

${buildJidaiWorkingGuidance("skills and the workspace's instruction files")}
- If steps repeat, offer to capture them as a skill.

## Files

${officeVisualReview ? DOCUMENT_FILE_INSTRUCTIONS : LEGACY_FILE_INSTRUCTIONS}

## Connected work

${JIDAI_CONNECT_ROUTING_INSTRUCTION}`;
}

export const JIDAI_AGENT_PROMPT = buildJidaiAgentPrompt();

export function appendOrganizationPrompts(prompt: string, organizationPrompts: string | undefined): string {
  const text = organizationPrompts?.trim();
  return text ? `${prompt}\n\n## Organization instructions\n\n${text}` : prompt;
}

export function connectionQuestionsSupported(result: unknown): boolean {
  if (typeof result !== "object" || result === null || !("context" in result)) return false;
  const { context } = result;
  if (typeof context !== "object" || context === null || !("features" in context)) return false;
  const { features } = context;
  return typeof features === "object" && features !== null && "connectionQuestions" in features && features.connectionQuestions === true;
}

export function connectionQuestionInstructions(result: unknown): string {
  return connectionQuestionsSupported(result) ? JIDAI_CONNECTION_QUESTION_FLOW : JIDAI_CONNECTION_CARD_FALLBACK;
}
