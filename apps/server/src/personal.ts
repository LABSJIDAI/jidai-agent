// What belongs to the person and to nobody's service: the lines Jidai knows about them, and the two programs of this Mac it may
// look into. The server shows and changes it for the window, the engine's plugin reads the same files.
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MAIL_SCRIPT } from "./mac-mail-script.js";

export type MacApp = "mail" | "calendar";
export const MAC_APPS: MacApp[] = ["mail", "calendar"];
export type Personal = Record<MacApp, boolean> & { learn: boolean };
const DEFAULTS: Personal = { mail: false, calendar: false, learn: true };

const SETTINGS = "personal.json";
const ABOUT = "about-me.md";
const KNOWS = "private-conversations.json";
const HEAD = "# What Jidai knows about me\n\nChange or delete any line. It counts from the next message on.\n\n";

function read(dir: string, name: string): string {
  try { return readFileSync(join(dir, name), "utf8"); } catch { return ""; }
}
function write(dir: string, name: string, text: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const half = join(dir, `.${name}.${process.pid}.${Date.now()}`);
  writeFileSync(half, text, { mode: 0o600 });
  renameSync(half, join(dir, name));
  chmodSync(join(dir, name), 0o600);
}
function json(text: string): unknown {
  try { return JSON.parse(text); } catch { return null; }
}

export function readPersonal(dir: string): Personal {
  const kept = json(read(dir, SETTINGS));
  const said = kept && typeof kept === "object" ? kept as Record<string, unknown> : {};
  const one = (name: keyof Personal) => typeof said[name] === "boolean" ? said[name] as boolean : DEFAULTS[name];
  return { mail: one("mail"), calendar: one("calendar"), learn: one("learn") };
}
export function changePersonal(dir: string, change: Partial<Personal>): Personal {
  const next = { ...readPersonal(dir), ...change };
  write(dir, SETTINGS, `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

// --- about the person: one line for each thing, with the day it was learned
const line = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 400);
const MOST_LINES = 300;

export const readAbout = (dir: string): string[] =>
  read(dir, ABOUT).split(/\r?\n/).filter((l) => /^- /.test(l)).map((l) => line(l.slice(2))).filter(Boolean).slice(0, MOST_LINES);
const writeAbout = (dir: string, lines: string[]) => write(dir, ABOUT, HEAD + lines.slice(0, MOST_LINES).map((l) => `- ${l}\n`).join(""));

/** The whole page as the person sees and changes it: one line for each thing. */
export function setAbout(dir: string, text: string): string[] {
  writeAbout(dir, text.split(/\r?\n/).map((l) => line(l.replace(/^\s*[-*]\s+/, ""))).filter(Boolean));
  return readAbout(dir);
}
export function remember(dir: string, fact: string, day: string): string {
  const text = line(fact);
  if (!text) return "";
  const known = readAbout(dir);
  const bare = (l: string) => l.replace(/ \(\d{4}-\d{2}-\d{2}\)$/, "").toLowerCase();
  if (!known.some((l) => bare(l) === text.toLowerCase())) writeAbout(dir, [...known, `${text} (${day})`]);
  return text;
}
/** Forgets every line with these words, and says which. */
export function wouldForget(dir: string, words: string): string[] {
  const wanted = line(words).toLowerCase();
  return wanted ? readAbout(dir).filter((l) => l.toLowerCase().includes(wanted)) : [];
}
export function forget(dir: string, words: string): string[] {
  const gone = wouldForget(dir, words);
  if (gone.length) writeAbout(dir, readAbout(dir).filter((l) => !gone.includes(l)));
  return gone;
}

// --- conversations in which something private was read, and the places on the web the person agreed to there
const MOST_CONVERSATIONS = 1000;
export function readPrivate(dir: string): Map<string, Set<string>> {
  const kept = json(read(dir, KNOWS));
  if (!kept || typeof kept !== "object" || Array.isArray(kept)) return new Map();
  return new Map(Object.entries(kept).map(([id, hosts]) => [id, new Set(Array.isArray(hosts) ? hosts.filter((h) => typeof h === "string") : [])]));
}
export function markPrivate(dir: string, conversation: string, hosts: string[] = []) {
  const all = readPrivate(dir);
  const before = all.get(conversation);
  if (before && hosts.every((h) => before.has(h))) return;
  all.delete(conversation);
  all.set(conversation, new Set([...before ?? [], ...hosts]));
  write(dir, KNOWS, JSON.stringify(Object.fromEntries([...all].slice(-MOST_CONVERSATIONS).map(([id, set]) => [id, [...set]]))));
}

// --- this Mac
export class MacTrouble extends Error {}
const LONGEST = 90_000;
const MOST_TEXT = 4_000_000;

function run(command: string, args: string[], signal?: AbortSignal): Promise<string> {
  return new Promise((done, fail) => {
    if (signal?.aborted) return fail(new MacTrouble("It was stopped."));
    const program = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    const [out, err]: [Buffer[], Buffer[]] = [[], []];
    let size = 0;
    let ended = false;
    const end = (then: () => void) => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      then();
    };
    const give = (why: string) => { program.kill("SIGKILL"); end(() => fail(new MacTrouble(why))); };
    const stop = () => give("It was stopped.");
    const timer = setTimeout(() => give("It took too long and was given up. Ask for less, such as a shorter time or one sender."), LONGEST);
    signal?.addEventListener("abort", stop);
    program.stdout.on("data", (chunk: Buffer) => { size += chunk.length; if (size > MOST_TEXT) give("That is too much at once. Ask for less."); else out.push(chunk); });
    program.stderr.on("data", (chunk: Buffer) => { if (err.length < 50) err.push(chunk); });
    program.on("error", (error) => end(() => fail(new MacTrouble(error.message))));
    program.on("close", (code) => end(() => {
      if (code === 0) return done(Buffer.concat(out).toString("utf8"));
      const said = Buffer.concat(err).toString("utf8");
      if (/-1743|not authori[sz]ed/i.test(said)) {
        return fail(new MacTrouble("macOS doesn't allow it. It can be switched on under System Settings › Privacy & Security › Automation › jidai-agent › Mail."));
      }
      if (/-1728|-600|can.t find application/i.test(said)) return fail(new MacTrouble("Mail isn't there, or it isn't set up on this Mac yet."));
      fail(new MacTrouble(said.trim().split("\n").at(-1)?.slice(0, 300) || `It ended with ${code}.`));
    }));
  });
}

export function macHelperPath(): string {
  if (process.env.JIDAI_MAC_HELPER) return process.env.JIDAI_MAC_HELPER;
  const here = dirname(fileURLToPath(import.meta.url));
  const packed = /^(.*)[\\/]app\.asar(?:[\\/]|$)/.exec(here);
  if (packed) return join(process.resourcesPath || packed[1], "helpers", "jidai-mac");
  return join(here, "../../desktop/resources/helpers/jidai-mac");
}
export type MacWay = { helper: string; standIn?: string };
export const macWay = (): MacWay => ({ helper: macHelperPath(), ...(process.env.JIDAI_MAC_STAND_IN ? { standIn: process.env.JIDAI_MAC_STAND_IN } : {}) });
export const hasMac = (way: MacWay = macWay()) => Boolean(way.standIn) || (process.platform === "darwin" && existsSync(way.helper));

/** One question to one program of this Mac. In a test somebody else answers: a program that gets the same words. */
export async function askMac<T extends object>(way: MacWay, app: MacApp, what: string, args: object = {}, signal?: AbortSignal): Promise<T> {
  const question = JSON.stringify({ ...args, do: what });
  const text = way.standIn
    ? await run(way.standIn, [app, question], signal)
    : app === "mail"
      ? await run("/usr/bin/osascript", ["-l", "JavaScript", "-e", MAIL_SCRIPT, question], signal)
      : await run(way.helper, [app, question], signal);
  const answer = json(text);
  if (!answer || typeof answer !== "object") throw new MacTrouble("The answer can't be understood.");
  if ("trouble" in answer && typeof answer.trouble === "string") throw new MacTrouble(answer.trouble);
  return answer as T;
}
