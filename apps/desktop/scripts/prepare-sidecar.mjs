// Puts the engine beside the app. It is jidai-code's own, built there by app/engine.sh. JIDAI_ENGINE says where it stands, in
// the environment or in app/local.env. An engine built with JIDAI_SIGNINS=all is for its builder only and is refused for a release.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { constants, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const at = process.argv.indexOf("--outdir");
const outdir = at > 0 ? resolve(process.argv[at + 1]) : join(here, "..", "resources", "sidecars");
const local = resolve(here, "../../../app/local.env");
const fromFile = existsSync(local) ? /^JIDAI_ENGINE=(.*)$/m.exec(readFileSync(local, "utf8"))?.[1].trim().replace(/^"|"$/g, "") : undefined;
const engine = process.env.JIDAI_ENGINE?.trim() || fromFile;
if (!engine || !existsSync(engine)) {
  console.error("Say with JIDAI_ENGINE where the engine is. docs/ENGINE.md tells how to get one.");
  process.exit(1);
}
const said = spawnSync(engine, ["--version"], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: process.env.HOME, JIDAI_CODE_HOME: join(outdir, ".profile") } });
const version = said.stdout?.trim().split("\n").at(-1)?.replace(/^jidai-engine v/, "") ?? "";
if (!/^\d+\.\d+\.\d+\+jidai\./.test(version)) {
  console.error(`${engine} isn't an engine of ours: ${version || said.stderr}`);
  process.exit(1);
}
const tried = JSON.parse(readFileSync(resolve(here, "../../../constants.json"), "utf8")).engineV2Version;
if (version.split("+")[0] !== tried) {
  console.error(`This engine is built from release ${version.split("+")[0]}, and the app was tried with ${tried}. Services, the sandbox and scheduled work lean on what is inside it. Run the tests in apps/server with the new one, then put its number into constants.json.`);
  process.exit(1);
}
if (version.endsWith(".own") && process.env.JIDAI_RELEASE === "1") {
  console.error("This engine has sign-ins that aren't ours to give to others. Build one without JIDAI_SIGNINS.");
  process.exit(1);
}
const triple = { "darwin-arm64": "aarch64-apple-darwin", "darwin-x64": "x86_64-apple-darwin", "linux-arm64": "aarch64-unknown-linux-gnu", "linux-x64": "x86_64-unknown-linux-gnu", "win32-arm64": "aarch64-pc-windows-msvc", "win32-x64": "x86_64-pc-windows-msvc" }[`${process.platform}-${process.arch}`];
const suffix = process.platform === "win32" ? ".exe" : "";
mkdirSync(outdir, { recursive: true });
for (const name of readdirSync(outdir)) rmSync(join(outdir, name), { recursive: true, force: true });
const names = [`jidai-engine${suffix}`, `jidai-engine-${triple}${suffix}`];
// On an Apple disk a copy takes no room.
for (const name of names) copyFileSync(engine, join(outdir, name), constants.COPYFILE_FICLONE);
const versions = `${JSON.stringify({ "jidai-engine": { version, sha256: createHash("sha256").update(readFileSync(engine)).digest("hex") } }, null, 2)}\n`;
for (const name of ["versions.json", `versions.json-${triple}`]) writeFileSync(join(outdir, name), versions);
console.log(`The engine is ${version}`);
