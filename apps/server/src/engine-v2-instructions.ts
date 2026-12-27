import { execFile } from "node:child_process";
import { glob, readFile, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { workspaceEngineConfigCandidates } from "@jidai/paths";
import constants from "../../../constants.json" with { type: "json" };
import { readJsoncFile } from "./jsonc.js";
import { globalSkillDirectories } from "./skills.js";
import { appendOrganizationPrompts, buildJidaiAgentPrompt, JIDAI_CONNECT_ROUTING_INSTRUCTION } from "./jidai-agent-prompt.js";

const CONNECT_DISCOVERY_INSTRUCTION = "Org services, skills, Workflows and Automations use Jidai Connect. Use the Code Mode catalog and search() for exact tool paths. Prefer a service's own tool; otherwise use search_capabilities then execute_capability with its returned name. Use get_skill for remote skills. Name only discovered services and skills. Use discovered remote-session tools for work requested on another computer or in the cloud.";

export const JIDAI_V2_INSTRUCTION_KEY = "jidai.context";
export const JIDAI_V2_CONFIGURED_INSTRUCTION_KEY = "jidai.configured-instructions";

export const ENGINE_IGNORES_CONFIGURED_INSTRUCTIONS = constants.engineV2Version === "2.0.26";

const CONFIGURED_INSTRUCTIONS_MAX_BYTES = 192 * 1024;

const execFileAsync = promisify(execFile);

async function matchFiles(pattern: string, cwd: string) {
  const matches: string[] = [];
  const found = typeof process.versions.bun === "string"
    ? new Bun.Glob(pattern).scan({ cwd, dot: true })
    : glob(pattern, { cwd });
  for await (const match of found) matches.push(match);
  return matches.sort();
}

function insideRoot(root: string, path: string) {
  const rel = relative(root, path);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function instructionDocument(path: string) {
  const name = basename(path);
  return /\.(?:md|mdc|markdown|txt)$/i.test(name) && !/\.env(?:$|\.(?!example$))/i.test(name);
}

async function gitIgnored(cwd: string, paths: string[]) {
  if (paths.length === 0) return new Set<string>();
  try {
    const run = execFileAsync("git", ["check-ignore", "-z", "--stdin"], { cwd, timeout: 5_000 });
    run.child.stdin?.end(paths.join("\0"));
    const { stdout } = await run;
    return new Set(stdout.split("\0").filter(Boolean));
  } catch (error) {
    const { code, stderr } = error as { code?: unknown; stderr?: unknown };
    if (code === 1) return new Set<string>();
    if (code === 128 && typeof stderr === "string" && /not a git repository/i.test(stderr)) return new Set<string>();
    if (code === "ENOENT" && !(await stat(join(cwd, ".git")).catch(() => null))) return new Set<string>();
    throw error;
  }
}

export async function readConfiguredInstructions(workspaceRoot: string): Promise<string | null> {
  const sources = new Set<string>();
  for (const path of workspaceEngineConfigCandidates(workspaceRoot)) {
    const { data } = await readJsoncFile<{ instructions?: unknown }>(path, {}, { allowInvalid: true });
    if (!Array.isArray(data?.instructions)) continue;
    for (const source of data.instructions) if (typeof source === "string") sources.add(source);
  }
  if (sources.size === 0) return null;
  const root = await realpath(workspaceRoot);
  const files: { path: string; real: string; name: string }[] = [];
  const seen = new Set<string>();
  for (const source of sources) {
    if (/^https?:\/\//i.test(source)) continue;
    const expanded = source.startsWith("~/") ? join(homedir(), source.slice(2)) : source;
    const pattern = (isAbsolute(expanded) ? relative(workspaceRoot, expanded) : expanded).split(sep).join("/");
    if (pattern === ".." || pattern.startsWith("../")) continue;
    for (const match of await matchFiles(pattern, workspaceRoot)) {
      const path = resolve(workspaceRoot, match);
      const real = await realpath(path).catch(() => null);
      if (!real || seen.has(real) || !insideRoot(root, real)) continue;
      if (!instructionDocument(path) || !instructionDocument(real)) continue;
      seen.add(real);
      files.push({ path, real, name: relative(root, real) });
    }
  }
  const ignored = await gitIgnored(workspaceRoot, files.map((file) => file.name));
  const blocks: string[] = [];
  let bytes = 0;
  for (const file of files) {
    if (ignored.has(file.name)) continue;
    const content = await readFile(file.real, "utf8").catch(() => null);
    if (content === null) continue;
    const block = `Instructions from: ${file.path}\n${content}`;
    const size = Buffer.byteLength(block);
    if (bytes + size > CONFIGURED_INSTRUCTIONS_MAX_BYTES) continue;
    bytes += size;
    blocks.push(block);
  }
  return blocks.length > 0 ? blocks.join("\n\n") : null;
}

const JIDAI_APP_INSTRUCTION = "For Jidai chats, sidebar groups or pending questions, use jidai_context with topic app instead of searching files. A sub-agent feeds only your reply: use one when the person or a tool's description asks for it, or when workspace instructions or an applicable skill call for delegation.";

const LATER_INSTRUCTION = "For work that recurs or comes later, use the `automation` namespace inside `execute`. The person sees what will run and when and decides, so don't ask them before. It runs only while this app is open and the computer is on: say so once.";

/** The one place skills are loaded from, written the way a person would say it. */
const SKILLS_INSTRUCTION = `A skill the person asks you to make goes into ${globalSkillDirectories().jidai.replace(homedir(), "~")}/<name>/SKILL.md, with name and description in its head. It is then there in every folder; skills inside the folder in work aren't loaded.`;

const SERVICES_INSTRUCTION = "Services the person connected are among your tools. If a task needs something that isn't connected, say what is missing and that it can be added under Abilities, and do the part that works without it.";

export function buildJidaiV2Instructions(_connectReady: boolean, organizationPrompts?: string, officeVisualReview = false): string {
  const prompt = buildJidaiAgentPrompt(officeVisualReview)
    .replace(`## Connected work\n\n${JIDAI_CONNECT_ROUTING_INSTRUCTION}`, [
      `## Jidai app\n\n${JIDAI_APP_INSTRUCTION}`,
      `## Later and again\n\n${LATER_INSTRUCTION}`,
      `## Skills\n\n${SKILLS_INSTRUCTION}`,
      `## Connected services\n\n${SERVICES_INSTRUCTION}`,
    ].join("\n\n"))
    .replaceAll("jidai-cloud_", "jidai-cloud.");
  return appendOrganizationPrompts(prompt, organizationPrompts);
}
