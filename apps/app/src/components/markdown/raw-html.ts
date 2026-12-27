import { Tokenizer } from "htmlparser2";

/**
 * HTML that stands in an answer, written anew so that it can only be read: a table, a drawing, words in a colour. What the app draws itself
 * knows its parts by class and by data-jidai-…, lays them over each other and gives them buttons. An answer has none of that. Otherwise it could lay a
 * harmless command over the one that is asked about, or draw a button that runs another command than the one that is shown.
 *
 * Every tag is written out again from its parts, so that nobody reads it differently from what was judged here. A piece can be half a pair, such as
 * `<td>` alone. What still counts as dangerous then is taken out afterwards, together with everything else (clean() in markdown-primitive.ts).
 */
export function plainHtml(html: string): string {
  let result = "";
  /** Inside of what isn't shown at all, until it ends. */
  let dropping: string | null = null;
  let tag = "";
  let attributes: [string, string][] = [];
  let name = "";
  let value = "";
  const open = (selfClosing: boolean) => {
    if (dropping !== null) return;
    if (NOT_SHOWN.has(tag)) {
      if (!selfClosing) dropping = tag;
      return;
    }
    if (!TAG.test(tag) || NOT_FOR_ANSWERS.has(tag)) return;
    const kept = attributes.flatMap(([key, said]) => {
      const now = attributeOf(key, said);
      return now === null ? [] : [` ${key}="${now.replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}"`];
    });
    result += `<${tag}${kept.join("")}${selfClosing ? "/" : ""}>`;
  };
  const tokenizer = new Tokenizer({ decodeEntities: false }, {
    ontext(start, end) { if (dropping === null) result += html.slice(start, end).replace(/</g, "&lt;").replace(/>/g, "&gt;"); },
    ontextentity() {},
    onopentagname(start, end) { tag = html.slice(start, end).toLowerCase(); attributes = []; },
    onattribname(start, end) { name = html.slice(start, end).toLowerCase(); value = ""; },
    onattribdata(start, end) { value += html.slice(start, end); },
    onattribentity() {},
    onattribend() { attributes.push([name, value]); },
    onopentagend() { open(false); },
    onselfclosingtag() { open(true); },
    onclosetag(start, end) {
      const closed = html.slice(start, end).trim().toLowerCase();
      if (dropping !== null) { if (closed === dropping) dropping = null; return; }
      if (TAG.test(closed) && !NOT_FOR_ANSWERS.has(closed) && !NOT_SHOWN.has(closed)) result += `</${closed}>`;
    },
    oncdata() {}, oncomment() {}, ondeclaration() {}, onprocessinginstruction() {}, onend() {},
  });
  tokenizer.write(html);
  tokenizer.end();
  return result;
}

const TAG = /^[a-z][a-z0-9-]*$/;
/** What is in these is no text to be read. */
const NOT_SHOWN = new Set(["script", "style", "title", "textarea", "xmp", "noscript", "noembed", "noframes", "plaintext", "iframe", "template", "select"]);
/** These do something, or lie over what else is there. What is in them stays. */
const NOT_FOR_ANSWERS = new Set([
  "html", "head", "body", "base", "link", "meta", "form", "button", "input", "option", "optgroup", "label", "fieldset", "legend", "output", "dialog", "menu",
  "slot", "portal", "frame", "frameset", "object", "embed", "applet", "marquee", "foreignobject", "animate", "set", "animatemotion", "animatetransform",
]);
const DROPPED = /^(?:class|for|form.*|list|role|tabindex|is|slot|part|name|target|rel|nonce|srcdoc|hidden|inert|accesskey|autofocus|contenteditable|draggable|popover.*|command.*|interest.*|anchor|on.*|data-.*|aria-(?!label$|hidden$).*)$/;
/** How words, cells and lines look. Not where they are, nor what lies over what. */
const LOOKS = /^(?:color|background(?:-color)?|text-(?:align|decoration|transform)|vertical-align|font(?:-(?:size|weight|style|family|variant))?|line-height|letter-spacing|white-space|(?:min-|max-)?(?:width|height)|padding(?:-\w+)?|border(?:-[a-z-]+)?|list-style(?:-type)?|fill(?:-\w+)?|stroke(?:-[a-z]+)?|stop-(?:color|opacity)|text-anchor)$/;

/** Names in a drawing get a word before them, so that none is one of the app's. */
const OWN = "said-";

/** What is left of an attribute, or null if nothing is. */
function attributeOf(name: string, value: string): string | null {
  if (!/^[a-z][a-z0-9:-]*$/.test(name) || DROPPED.test(name)) return null;
  if (name === "id") return /^[\w.-]+$/.test(value) ? OWN + value : null;
  if (name === "style") {
    const looks = value.split(";").map((part) => part.trim()).filter((part) => {
      const [, property, said] = /^([a-z-]+)\s*:\s*(.+)$/is.exec(part) ?? [];
      return property !== undefined && LOOKS.test(property.toLowerCase()) && /^[\w\s#.,%()'/+-]*$/.test(said!) && !/url|image|expression/i.test(said!);
    });
    return looks.length ? looks.join("; ") : null;
  }
  // The links of a page to its own parts, and of a drawing to its own.
  if (/^(?:xlink:)?href$/.test(name) && /^#[\w.-]+$/.test(value)) return `#${OWN}${value.slice(1)}`;
  return value.replace(/url\(\s*(['"]?)#/gi, `url($1#${OWN}`);
}
