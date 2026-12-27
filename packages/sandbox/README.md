# @jidai/sandbox — composable infrastructure

One vocabulary for the sandboxes Jidai jobs use. MIT-licensed, no runtime
SDK dependency. Providers own transport; jobs own policy.

## Two minutes: use a computer

```ts
import { ensureRunning, sandboxName, SCOPE_LABEL, withBlocks } from "@jidai/sandbox"

const { run, files } = withBlocks(provider, ["run", "files"], "computer")
const box = await ensureRunning(provider, {
  idempotencyKey: sandboxName("development", "computer", conversationId),
  image: provider.currentImage(),
  labels: { [SCOPE_LABEL]: "development" },
  env: {}, storage: [], exposePorts: [],
}, { timeoutMs: 60_000 })

await files.write(box, "/tmp/input.txt", new TextEncoder().encode("hello"), { timeoutMs: 10_000 })
const result = await run(box, {
  command: "cat input.txt", cwd: "/tmp", env: {}, timeoutMs: 30_000,
})
// result: { exitCode: 0, stdout: "hello", stderr: "" }
```

`withBlocks` checks requirements *before provisioning*, and returns a narrowed
TypeScript type. A block is its implementation, not a second boolean flag.
The independently typed interfaces in `blocks.ts` can be supplied separately;
today's provider adapters bind their blocks to the same compute reference.
Arbitrary cross-provider mounts are not promised.

## What is in here

- `provider.ts`: what every sandbox can do: start, stop, run, endpoints, storage.
- `blocks.ts`: running a command, files, pausing and snapshots, each to be asked for by itself.
- `errors.ts`: `SandboxError`. States and codes are the same for all of them.
- `lifecycle.ts`: names, checks, waking up, and cleaning up by an exact label.
- `testing`: a pretended sandbox, and the cases every adapter has to pass.

`sandbox-microsandbox` runs one on this computer, and it is the one the app offers. `sandbox-daytona`, `sandbox-freestyle` and
`sandbox-differently` speak to services of those names, with a key of your own.

A command that ends with an error is a normal `RunResult`. One that takes too long throws `SandboxError`, and that doesn't say it was stopped.

```sh
pnpm --filter @jidai/sandbox test
```
