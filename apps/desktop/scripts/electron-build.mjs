import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { prepareServerConstants } from "./prepare-server-constants.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const desktopRoot = resolve(__dirname, "..");
const repoRoot = resolve(desktopRoot, "../..");
const electronSidecarDir = resolve(desktopRoot, "resources", "sidecars");
const electronHelperDir = resolve(desktopRoot, "resources", "helpers");
const electronRoot = resolve(desktopRoot, "electron");
const packagedServerRoot = resolve(desktopRoot, "server");
const packagedRuntimeRoot = resolve(desktopRoot, ".electron-runtime", "node_modules");

const pnpmCmd = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const nodeCmd = process.execPath;

function needsShell(command) {
  return process.platform === "win32" && /\.(cmd|bat)$/i.test(command);
}

function run(command, args, cwd, env) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    shell: needsShell(command),
    env: env ? { ...process.env, ...env } : process.env,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run(nodeCmd, ["--test", ...["prepare-runtime-node-modules.test.mjs", "prepare-packaged-sandbox-image.test.mjs", "packaged-runtime-dependencies.test.mjs", "packaged-native-signing.test.mjs"].map((name) => resolve(__dirname, name))], desktopRoot);
run(nodeCmd, [resolve(__dirname, "prepare-sidecar.mjs"), "--force", "--outdir", electronSidecarDir], desktopRoot);
// CI restores helpers for the exact native sources and toolchain. Their own
// fingerprints still rebuild changed sources or missing outputs on a cache miss.
const helperBuildArgs = process.env.JIDAI_REUSE_NATIVE_HELPERS === "true" ? [] : ["--force"];
run(nodeCmd, [resolve(__dirname, "prepare-computer-use-helper.mjs"), ...helperBuildArgs, "--outdir", electronHelperDir], desktopRoot);
run(nodeCmd, [resolve(__dirname, "prepare-dictation-helper.mjs"), "--outdir", electronHelperDir], desktopRoot);
run(nodeCmd, [resolve(__dirname, "prepare-mac-helper.mjs"), "--outdir", electronHelperDir], desktopRoot);
// Build before staging: the runtime copy must contain this checkout's ESM.
run(pnpmCmd, ["--filter", "@jidai/computer-use", "build"], repoRoot);
// Remote computers for computer use load these lazily from their builds.
run(pnpmCmd, ["--filter", "@jidai/sandbox", "--filter", "@jidai/sandbox-freestyle", "--filter", "@jidai/sandbox-daytona", "--filter", "@jidai/sandbox-microsandbox", "build"], repoRoot);
// The staged @jidai/types serves every export from this build.
run(pnpmCmd, ["--filter", "@jidai/types", "build"], repoRoot);
// Compile the server and its workspace dependencies (including @jidai/computers)
// before copying them into the runtime. --server-built supplies those outputs from CI.
if (!process.argv.includes("--server-built")) {
  run(pnpmCmd, ["--filter", "jidai-server", "build"], repoRoot);
}
run(nodeCmd, [resolve(__dirname, "prepare-runtime-node-modules.mjs"), "--outdir", packagedRuntimeRoot], desktopRoot);
run(nodeCmd, [resolve(__dirname, "prepare-packaged-sandbox-image.mjs"), "--outdir", resolve(desktopRoot, ".electron-runtime", "sandbox-image")], desktopRoot);
run(nodeCmd, [resolve(__dirname, "licences.mjs"), "--out", resolve(desktopRoot, ".electron-runtime", "LICENCES.txt")], desktopRoot);
// JIDAI_ELECTRON_BUILD tells Vite to emit relative asset paths so
// index.html resolves /assets/* correctly when loaded via file:// from
// inside the packaged .app bundle.
run(pnpmCmd, ["--filter", "@jidai/app", "build"], repoRoot, {
  JIDAI_ELECTRON_BUILD: "1",
});
// Relocate repository constants for every compiled server module, including v2.
const serverDistDir = resolve(repoRoot, "apps", "server", "dist");
prepareServerConstants(serverDistDir, resolve(repoRoot, "constants.json"));
rmSync(packagedServerRoot, { recursive: true, force: true });
cpSync(serverDistDir, resolve(packagedServerRoot, "dist"), { recursive: true });
copyFileSync(resolve(repoRoot, "apps", "server", "package.json"), resolve(packagedServerRoot, "package.json"));
for (const fileName of readdirSync(electronRoot).filter((name) => name.endsWith(".mjs")).sort()) {
  run(nodeCmd, ["--check", resolve(electronRoot, fileName)], repoRoot);
}
run(nodeCmd, [resolve(__dirname, "check-electron-bridge.mjs")], repoRoot);

process.stdout.write(
  `${JSON.stringify(
    {
      ok: true,
      renderer: "apps/app/dist",
      electronMain: "apps/desktop/electron/main.mjs",
      electronPreload: "apps/desktop/electron/preload.mjs",
    },
    null,
    2,
  )}\n`,
);
