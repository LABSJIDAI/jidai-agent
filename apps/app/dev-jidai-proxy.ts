interface DevJidaiProxyOptions {
  target: string;
  changeOrigin: boolean;
  ws: boolean;
  rewrite: (path: string) => string;
}

export function devJidaiProxy(env: NodeJS.ProcessEnv): Record<string, DevJidaiProxyOptions> {
  if (env.JIDAI_DEV_MODE !== "1" || !env.JIDAI_DEV_JIDAI_PROXY_TARGET) return {};
  const target = new URL(env.JIDAI_DEV_JIDAI_PROXY_TARGET);
  if (target.protocol !== "http:" || target.hostname !== "127.0.0.1" || !target.port
    || target.username || target.password || target.pathname !== "/" || target.search || target.hash) {
    throw new Error("Invalid development-only Jidai proxy configuration.");
  }
  return {
    "/api/jidai": {
      target: target.origin,
      changeOrigin: true,
      ws: true,
      rewrite: (path: string) => path.replace(/^\/api\/jidai(?=\/|\?|$)/, "") || "/",
    },
  };
}
