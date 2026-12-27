import assert from "node:assert/strict";
import { test } from "node:test";
import { buildNukeManifest } from "./nuke.mjs";

test("a reset deletes only what this app made, also where somebody has other programs of this kind", () => {
  const home = "/Users/somebody";
  const { deletePaths } = buildNukeManifest({
    env: { JIDAI_CODE_DB: `${home}/mine.db`, JIDAI_CODE_CONFIG_DIR: `${home}/mine`, XDG_STATE_HOME: `${home}/state` },
    homedir: home,
    platform: "darwin",
    userDataPath: `${home}/Library/Application Support/com.openjidai.agent`,
    workspacePaths: [`${home}/Jidai Chat`],
  });
  assert.ok(deletePaths.length > 10);
  const ours = /\/(?:jidai-agent|\.jidai-agent|com\.openjidai\.agent[^/]*)(?:\/|$)|^\/Users\/somebody\/Jidai Chat\/\.jidai-code\/jidai(?:\.json)?$/;
  assert.deepEqual(deletePaths.filter((path) => !ours.test(path)), []);
});
