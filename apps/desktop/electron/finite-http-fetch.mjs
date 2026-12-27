/**
 * Chromium's main and renderer HTTP/1.1 clients can share saturated socket
 * pools. Only plain loopback HTTP may use Node networking; external requests
 * retain Chromium's OS certificate trust and proxy support.
 *
 * @param {string} url
 * @param {RequestInit} init
 * @param {typeof fetch} externalFetch
 */
export function fetchFiniteDesktopHttp(url, init, externalFetch) {
  const target = new URL(url);
  const loopback = target.protocol === "http:"
    && ["127.0.0.1", "localhost", "[::1]"].includes(target.hostname);
  // Addresses under .invalid lead nowhere by design (RFC 2606): they stand where another product had its service.
  // Nobody is asked for them, not even for the name.
  if (target.hostname.endsWith(".invalid")) return Promise.resolve(new Response(null, { status: 503 }));
  if (!loopback) return externalFetch(url, init);
  // loopback-fetch: validated HTTP loopback only; reject redirects so credentials and Node networking cannot escape to an external origin.
  return fetch(url, { ...init, redirect: "error" });
}
