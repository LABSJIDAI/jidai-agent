/**
 * A preview of an HTML file runs what is written in it, in a frame that reaches nothing of the app. Neither does it reach anything else: what it draws it
 * has with it. The window's own rules say the same of the web, these also of this computer. They stand before everything the file says, and rules of its own
 * can only add to them. What trusted types are for here is told in the desktop's frames.cjs.
 */
const RULES = [
  "default-src 'none'", "script-src 'unsafe-inline' 'wasm-unsafe-eval' data: blob:", "style-src 'unsafe-inline' data: blob:",
  ...["img-src", "media-src", "font-src", "connect-src", "worker-src", "frame-src"].map((what) => `${what} data: blob:`),
  "form-action 'none'", "base-uri 'none'", "require-trusted-types-for 'script'",
].join("; ");

/** The word before an address the page wants to go to. */
const LEADS = "jidai-preview-link ";
/** A link would only lead to an empty frame. So the page says where it leads, and the person is shown it. Whatever else the page says this way is shown just the same. */
const TELLS = `<script>addEventListener("click",(e)=>{const a=e.composedPath().find((n)=>n.localName==="a"&&n.href);if(!a||/^#/.test(a.getAttribute("href")??""))return;e.preventDefault();parent.postMessage(${JSON.stringify(LEADS)}+a.href,"*")},true)</script>`;
/** Where a page wants to go, if that is what it said, and if it is somewhere on the web. */
export const leadsTo = (said: unknown): string | null => {
  const address = typeof said === "string" && said.startsWith(LEADS) ? URL.parse(said.slice(LEADS.length)) : null;
  return address && /^https?:$/.test(address.protocol) ? address.href : null;
};

export function fencedPage(html: string): string {
  // After the doctype, or the page would be drawn by the rules of the nineties.
  const start = /^(?:\uFEFF|\s|<!--(?!>|->)[\s\S]*?-->)*<!doctype[^>]*>/i.exec(html)?.[0] ?? "";
  return `${start}<meta http-equiv="Content-Security-Policy" content="${RULES}">${TELLS}${html.slice(start.length)}`;
}

/** Whether a page counts on something from the web, which it doesn't get here. A link somebody can follow isn't meant. */
export const needsTheWeb = (html: string): boolean =>
  /<(?:script|img|iframe|source|video|audio|embed|image)\b[^>]*\s(?:src|srcset|xlink:href|href)\s*=\s*["']?\s*(?:https?:)?\/\//i.test(html)
  || /<link\b(?=[^>]*\brel\s*=\s*["']?[^"'>]*(?:stylesheet|preload|icon))[^>]*\shref\s*=\s*["']?\s*(?:https?:)?\/\//i.test(html)
  || /(?:@import\s*(?:url\()?|url\()\s*["']?\s*(?:https?:)?\/\/|\b(?:import|from)\s*\(?\s*["']https?:\/\/|\bfetch\s*\(\s*["'`]https?:\/\//i.test(html);
