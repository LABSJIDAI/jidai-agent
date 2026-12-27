// Makes the app's icons of brand/icons.txt: node brand/icons.mjs
import { readFileSync, writeFileSync } from "node:fs";

const here = new URL(".", import.meta.url);
const number = (n) => String(+n.toFixed(3));
const names = new Set();
let out = "";
for (const block of readFileSync(new URL("icons.txt", here), "utf8").trim().split("\n\n").slice(1)) {
  const [head, ...rows] = block.split("\n");
  if (rows.length !== 7 || rows.some((row) => !/^[#.]{7}$/.test(row))) throw new Error(`${head} is not seven by seven`);
  const d = rows.flatMap((row, y) => [...row].map((c, x) => (c === "#" ? `M${x} ${number(y + 0.5)}a.5 .5 0 1 0 1 0a.5 .5 0 1 0-1 0Z` : ""))).join("");
  const [first, ...more] = head.split(" ");
  for (const name of [first, ...more]) if (names.has(name)) throw new Error(`${name} is drawn twice`); else names.add(name);
  out += `export const ${first} = dotted("${first}", "${d}");\n${more.map((name) => `export const ${name} = ${first};\n`).join("")}`;
}
writeFileSync(new URL("../apps/app/src/brand/icons.tsx", here), `// Made by brand/icons.mjs from brand/icons.txt.
import { dotted, Waiting, type DottedIcon, type DottedIconProps } from "./dotted";

export type LucideIcon = DottedIcon;
export type LucideProps = DottedIconProps;
export const Loader2 = Waiting;
export const Loader2Icon = Waiting;
export const LoaderCircle = Waiting;
${out}`);
console.log(`${names.size} icons`);
