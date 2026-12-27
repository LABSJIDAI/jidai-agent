# @jidai/agent-rules

The rules around the engine, each written once: how a model is set up, what the agent is told, which tools it sees, and when it asks.
`apps/server` loads them.

Nothing in here needs a computer: no files, no processes, no sockets, no Electron. `src/portable.test.ts` fails otherwise.

```text
src/models/         model and provider rules
src/instructions/   prompt and context text
src/plugins/        engine plugins
src/approvals/      what runs, what asks, what is refused
src/host.ts         what a rule may ask of the place it runs
```

Import a module by path: `@jidai/agent-rules/models/compatibility`. A plugin here is a function over the parts of the engine's context it uses,
and `apps/server/src/engine-plugins/<name>.ts` hands it on, because the packed app loads plugins by that path.
