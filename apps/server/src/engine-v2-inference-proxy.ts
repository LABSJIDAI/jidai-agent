export type ProviderProxyFetch = (url: string, init?: RequestInit) => Promise<Response>;
export function providerProxyBaseAllowed(base: string): boolean {
  try {
    const url = new URL(base);
    return !url.username && !url.password && !url.search && !url.hash
      && (url.protocol === "https:" || (url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)));
  } catch { return false; }
}
