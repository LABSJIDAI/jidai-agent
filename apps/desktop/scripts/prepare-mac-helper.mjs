// Builds jidai-mac, which reaches the person's calendar. Only a Mac has one to reach.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const at = process.argv.indexOf("--outdir");
const out = resolve(at > 0 ? process.argv[at + 1] : join(desktop, "resources", "helpers"));
const program = join(out, "jidai-mac");
const mark = join(out, "jidai-mac.sha256");
if (process.platform !== "darwin") process.exit(0);

const [source, plist] = ["main.swift", "Info.plist"].map((name) => join(desktop, "native", "mac", name));
const hash = createHash("sha256").update(process.arch);
for (const file of [source, plist, fileURLToPath(import.meta.url)]) hash.update(readFileSync(file));
const now = hash.digest("hex");
if (existsSync(program) && existsSync(mark) && readFileSync(mark, "utf8") === now) process.exit(0);
mkdirSync(out, { recursive: true });
const made = spawnSync("swiftc", ["-O", "-target", `${process.arch === "x64" ? "x86_64" : "arm64"}-apple-macos14.0`, source, "-o", program,
  "-Xlinker", "-sectcreate", "-Xlinker", "__TEXT", "-Xlinker", "__info_plist", "-Xlinker", plist], { stdio: "inherit" });
if (made.error || made.status !== 0) throw new Error(`swiftc failed for jidai-mac: ${made.error?.message ?? made.status}`);
writeFileSync(mark, now);
console.log("Built jidai-mac");
