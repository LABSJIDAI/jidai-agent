// Writes down whose work goes into the app: node scripts/licences.mjs --out FILE
//
// Our own licence with those of OpenWork and OpenCode, then every package that is needed to run it with its own text, then the parts that are
// no packages. The engine brings its own list along, which lies beside it (docs/ENGINE.md).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const out = resolve(process.argv[process.argv.indexOf("--out") + 1]);
const read = (...path) => readFileSync(join(root, ...path), "utf8").trim();

const listed = spawnSync("pnpm", ["licenses", "list", "--prod", "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
if (listed.status !== 0) throw new Error(`pnpm couldn't list the licences: ${listed.stderr || listed.stdout}`);
const packages = Object.values(JSON.parse(listed.stdout)).flat().filter((p) => !p.name.startsWith("@jidai/")).sort((a, b) => a.name.localeCompare(b.name));

/** One text stands once, with everybody it is from above it: most of the MIT texts differ in one line only, and that line is the notice. */
const texts = new Map();
const without = [];
for (const { name, versions, paths, license } of packages) {
  const file = paths.flatMap((path) => (existsSync(path) ? readdirSync(path).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f)).map((f) => join(path, f)) : []))[0];
  const who = `${name} ${versions.join(", ")} (${license})`;
  const text = file && readFileSync(file, "utf8").replace(/\r/g, "").trim();
  if (!text) without.push(who);
  else texts.set(text, [...(texts.get(text) ?? []), who]);
}

const engine = process.env.JIDAI_ENGINE?.trim() || (existsSync(join(root, "app/local.env")) ? /^JIDAI_ENGINE=(.*)$/m.exec(read("app/local.env"))?.[1].trim().replace(/^"|"$/g, "") : "");
const engines = [`${engine}-LICENCES.md`, join(dirname(engine || "."), "THIRD_PARTY_NOTICES.md")].find((f) => engine && existsSync(f));

const line = "\n\n" + "-".repeat(100) + "\n\n";
const parts = [
  `jidai-agent\n\n${read("LICENSE")}`,
  `OpenWork, from which the app is built (https://github.com/different-ai/openwork)\n\n${read("LICENSES/OpenWork.txt")}`,
  `OpenCode, from which the engine is built (https://github.com/anomalyco/opencode)\n\n${read("LICENSES/OpenCode.txt")}`,
  `Hanken Grotesk\n\n${read("brand/fonts/HankenGrotesk-LICENSE.txt")}`,
  `DM Mono\n\n${read("brand/fonts/DMMono-LICENSE.txt")}`,
  `The sandbox

It starts a small Linux of its own. libkrunfw holds the Linux kernel (https://github.com/containers/libkrunfw), and the image alpine/git holds
BusyBox and Git (https://hub.docker.com/r/alpine/git). All three are under the GNU General Public License, version 2. Their sources stand at
https://kernel.org, https://busybox.net and https://git-scm.com, and the way they were built at the two addresses before.`,
  ...[...texts].map(([text, who]) => `${who.join("\n")}\n\n${text}`),
  ...(without.length ? [`These packages name their licence and bring no text along:\n\n${without.join("\n")}`] : []),
  ...(engines ? [`The engine\n\n${readFileSync(engines, "utf8").trim()}`] : []),
];
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, parts.join(line) + "\n");
console.log(`Licences: ${packages.length} packages, ${without.length} without a text of their own${engines ? "" : ", and none of the engine's, whose list isn't beside it"}`);
