# The server

A part of the app: it runs inside it, keeps the folders, the settings and the connections, and starts the engine. It isn't published by itself.

`pnpm --dir apps/server exec tsc -p tsconfig.json --noEmit` checks its types. A single test runs with `bun test test/NAME.test.ts`; those that need an
engine take the one named in `app/local.env` ([how to get one](../../docs/ENGINE.md)).
