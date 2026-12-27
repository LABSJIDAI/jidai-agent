// Makes every picture of our mark the app needs, out of the shapes in brand/ui/shapes.js: node brand/make.mjs (on a Mac)
import { execFileSync } from "node:child_process"
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

const HERE = import.meta.dirname
const APP = path.join(HERE, "../apps/app")
const ICONS = path.join(HERE, "../apps/desktop/resources/icons")
const { MARKS, WORDS } = await import(`data:text/javascript,${encodeURIComponent(readFileSync(path.join(HERE, "ui/shapes.js"), "utf8"))}`)

const box = (dots, pad = 0) => {
  const [l, t, r, b] = [Math.min(...dots.map((d) => d[0] - d[2])), Math.min(...dots.map((d) => d[1] - d[2])), Math.max(...dots.map((d) => d[0] + d[2])), Math.max(...dots.map((d) => d[1] + d[2]))]
  const side = Math.max(r - l, b - t) + pad * 2
  return [(l + r) / 2 - side / 2, (t + b) / 2 - side / 2, side, side].map((n) => +n.toFixed(2)).join(" ")
}
const circles = (dots) => dots.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join("")
const mark = (dots, fill, pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box(dots, pad)}" fill="${fill}">${circles(dots)}</svg>\n`
const { big, small } = MARKS.agent
const pub = (name) => path.join(APP, "public", name)
writeFileSync(pub("jidai-mark.svg"), mark(big, "#2747B8", 2))
writeFileSync(pub("jidai-sidebar-mark.svg"), mark(small, "#101735", 2))
writeFileSync(pub("jidai-logo-square.svg"), mark(big, "#2747B8", 16))

const shape = JSON.stringify
writeFileSync(
  path.join(HERE, "../packages/ui/src/react/jidai-mark.tsx"),
  `/** @jsxImportSource react */

const DOTS: readonly (readonly [number, number, number])[] = ${shape(small)}

/** The footprint of the house gecko, in the ink of what stands around it. */
export function JidaiMark({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="${box(small, 2)}" fill="currentColor" width={size} height={size} className={className} role="img" aria-label="Jidai">
      {DOTS.map(([x, y, r]) => <circle key={\`\${x} \${y}\`} cx={x} cy={y} r={r} />)}
    </svg>
  );
}
`,
)
const { d, dots, w } = WORDS.agent
mkdirSync(path.join(APP, "src/brand"), { recursive: true })
writeFileSync(
  path.join(APP, "src/brand/wordmark.tsx"),
  `/** @jsxImportSource react */

const DOTS: readonly (readonly [number, number, number])[] = ${shape(dots)}

/** The name, written in one line, with the lamp's light on its dots. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <svg viewBox="-4 -156 ${w + 8} 212" className={className} role="img" aria-label="jidai-agent">
      <path d="${d}" fill="none" stroke="currentColor" strokeWidth={21} strokeLinejoin="round" />
      <g fill="var(--lamp)">{DOTS.map(([x, y, r]) => <circle key={\`\${x} \${y}\`} cx={x} cy={y} r={r} />)}</g>
    </svg>
  );
}
`,
)
copyFileSync(path.join(HERE, "ui/shapes.js"), path.join(APP, "src/brand/shapes.js"))
mkdirSync(pub("fonts"), { recursive: true })
for (const f of ["HankenGrotesk-Regular", "HankenGrotesk-Medium", "HankenGrotesk-SemiBold", "DMMono-Regular"]) copyFileSync(path.join(HERE, "fonts", `${f}.woff2`), pub(`fonts/${f}.woff2`))
for (const f of ["HankenGrotesk-LICENSE.txt", "DMMono-LICENSE.txt"]) copyFileSync(path.join(HERE, "fonts", f), pub(`fonts/${f}`))

// The icon of the app, in every size somebody asks for.
const tmp = mkdtempSync(path.join(tmpdir(), "jidai-icon-"))
const set = path.join(tmp, "icon.iconset")
writeFileSync(path.join(tmp, "mark.json"), shape(MARKS.agent))
execFileSync("swift", [path.join(HERE, "icon.swift"), path.join(tmp, "mark.json"), set])
execFileSync("iconutil", ["-c", "icns", set, "-o", path.join(ICONS, "icon.icns")])
const from = (px) => path.join(set, { 1024: "icon_512x512@2x.png", 512: "icon_512x512.png", 256: "icon_256x256.png", 128: "icon_128x128.png", 32: "icon_32x32.png", 16: "icon_16x16.png" }[px] ?? "icon_512x512.png")
const size = (px, to) => {
  copyFileSync(from(px), to)
  execFileSync("sips", ["-z", String(px), String(px), to], { stdio: "ignore" })
}
for (const to of ["computer-use.icns", "dev/icon-dev.icns"]) copyFileSync(path.join(ICONS, "icon.icns"), path.join(ICONS, to))
size(1024, path.join(ICONS, "icon.png"))
size(1024, path.join(ICONS, "dev/icon.png"))
size(256, path.join(ICONS, "dev/128x128@2x.png"))
for (const px of [16, 24, 32, 48, 64, 96, 128, 256, 512]) size(px, path.join(ICONS, `linux/${px}x${px}.png`))
size(16, pub("favicon-16x16.png"))
size(32, pub("favicon-32x32.png"))
size(180, pub("apple-touch-icon.png"))
// An .ico is a list of PNGs with a small head.
const parts = [16, 32, 48, 256].map((px) => (size(px, path.join(tmp, `${px}.png`)), [px, readFileSync(path.join(tmp, `${px}.png`))]))
const head = Buffer.alloc(6 + 16 * parts.length)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(parts.length, 4)
let at = head.length
parts.forEach(([px, png], n) => {
  const o = 6 + 16 * n
  head.writeUInt8(px % 256, o)
  head.writeUInt8(px % 256, o + 1)
  head.writeUInt16LE(1, o + 4)
  head.writeUInt16LE(32, o + 6)
  head.writeUInt32LE(png.length, o + 8)
  head.writeUInt32LE(at, o + 12)
  at += png.length
})
writeFileSync(path.join(ICONS, "icon.ico"), Buffer.concat([head, ...parts.map(([, png]) => png)]))
rmSync(tmp, { recursive: true, force: true })
console.log("made")
