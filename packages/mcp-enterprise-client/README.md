# @jidai/mcp-enterprise-client

A client for MCP servers on the web: sign-in with OAuth and PKCE, tokens that are renewed, sessions, deadlines, and errors with a code instead of
the server's own words.

It stores nothing and opens no connection by itself. Whoever uses it hands it a `fetch`, a clock, and a place for sign-ins and tokens, so it can be
tried without a network.

What it holds to:

- Every request has a deadline and can be stopped. Nothing is stored after a deadline was reported.
- A sign-in counts once, for the client it was begun with, until it expires.
- A token that has expired is renewed with its refresh token or thrown away.
- Secrets never stand in what it reports.

```sh
pnpm --filter @jidai/mcp-enterprise-client test
```
