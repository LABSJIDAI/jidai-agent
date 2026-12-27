const ENGINE_IDENTITY = "You are an AI agent running in the engine, a coding agent harness.";
const JIDAI_HOST = "You are an AI agent running in Jidai, an app for everyday work built on the engine.";

export function nameJidai(system: unknown): void {
  if (!Array.isArray(system)) return;
  const [first] = system;
  if (typeof first !== "object" || first === null || !("text" in first) || typeof first.text !== "string") return;
  if (first.text.startsWith(ENGINE_IDENTITY)) first.text = `${JIDAI_HOST}${first.text.slice(ENGINE_IDENTITY.length)}`;
}
