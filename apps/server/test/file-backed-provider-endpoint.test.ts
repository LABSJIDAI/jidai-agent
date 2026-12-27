import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hasReadyFileBackedProviderEndpoint } from "../src/file-backed-provider-endpoint.js";

const provider = "fixture-provider";

async function inWorkspace(run: (root: string, writeConfig: (baseURL: string) => Promise<void>) => Promise<void>) {
  const scratch = await mkdtemp(join(tmpdir(), "file-backed-provider-"));
  const root = join(scratch, "workspace");
  await mkdir(root);
  const before = process.env.JIDAI_ENGINE_CONFIG_DIR;
  process.env.JIDAI_ENGINE_CONFIG_DIR = root;
  try {
    await run(root, baseURL => writeFile(join(root, "jidai-code.jsonc"), JSON.stringify({
      provider: { [provider]: { npm: "@ai-sdk/openai-compatible", options: { baseURL } } },
    })));
  } finally {
    if (before === undefined) delete process.env.JIDAI_ENGINE_CONFIG_DIR;
    else process.env.JIDAI_ENGINE_CONFIG_DIR = before;
    await rm(scratch, { recursive: true, force: true });
  }
}

test("only a ready file-backed compatible base URL can trigger a refresh", async () => {
  await inWorkspace(async (root, writeConfig) => {
    await writeConfig("{file:./endpoint}");
    expect(await hasReadyFileBackedProviderEndpoint(provider)).toBe(false);
    const endpoint = join(root, "endpoint");
    await writeFile(endpoint, "\n");
    expect(await hasReadyFileBackedProviderEndpoint(provider)).toBe(false);
    await writeFile(endpoint, "https://models.example.com/v1\n");
    expect(await hasReadyFileBackedProviderEndpoint(provider)).toBe(true);
    expect(await hasReadyFileBackedProviderEndpoint("another-provider")).toBe(false);
    await writeConfig("https://models.example.com/v1");
    expect(await hasReadyFileBackedProviderEndpoint(provider)).toBe(false);
  });
});

test("an invalid endpoint or reference outside the configuration directory cannot trigger a refresh", async () => {
  await inWorkspace(async (root, writeConfig) => {
    await writeConfig("{file:./endpoint}");
    await writeFile(join(root, "endpoint"), "/v1\n");
    expect(await hasReadyFileBackedProviderEndpoint(provider)).toBe(false);
    const outside = join(root, "..", "outside-endpoint");
    await writeFile(outside, "https://models.example.com/v1\n");
    await writeConfig("{file:../outside-endpoint}");
    expect(await hasReadyFileBackedProviderEndpoint(provider)).toBe(false);
    await symlink(outside, join(root, "linked-endpoint"));
    await writeConfig("{file:./linked-endpoint}");
    expect(await hasReadyFileBackedProviderEndpoint(provider)).toBe(false);
  });
});
