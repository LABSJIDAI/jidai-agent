/** @jsxImportSource react */
import { useEffect, useRef } from "react"

import { Gecko, Life, World } from "./gecko.js"
import { lines, type Spot } from "./gecko-words"

/** As long as in jidai-code: 95 points, on dots 4 points apart. */
const LONG = 0.95
const GAP = 4
/** Nobody touches anything for so long: it goes to sleep, and the window stops drawing it all the time. */
const TIRED = 45_000

/** Blocks it walks around. */
const ROOMS = "[data-keep-off]"
/** Where a step is going on now. */
const WORK = "[data-loading-message], [data-compact-live], [data-live-steps]"
/** What is "now": a band from one side of the pane to the other. */
const NOW = "[data-now]"
const PANE = "[data-now-pane]"

/**
 * The ground of the window: a field of dots, a lamp, and a gecko that lives there. It stands behind everything in the same box,
 * is drawn softer behind a line of words, and goes to where the agent is at work. It draws only while somebody can see it.
 * The band that is "now" is drawn here as well, so that its edges are made of the same dots. Without a canvas brand.css colours it.
 */
export function GeckoField() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const at = canvas.current
    const box = at?.parentElement
    if (!at || !box) return
    const calm = matchMedia("(prefers-reduced-motion: reduce)")
    const root = document.documentElement
    let world: World | undefined
    let drawn = ""
    let laid = ""
    let sized = ""
    let mode = ""
    let running = true
    let before = 0
    let touched = performance.now()

    const place = (e: Element) => {
      const o = at.getBoundingClientRect()
      const b = e.getBoundingClientRect()
      return { x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height }
    }
    const spots = () => [...box.querySelectorAll(ROOMS)].map(place).filter((b) => b.w > 0 && b.h > 0)
    const bands = () => [...box.querySelectorAll(NOW)].flatMap((e, _n, all) => {
      const b = place(e)
      if (b.w < 1 || b.h < 1) return []
      // At the foot of the window it goes on below it.
      if (b.y + b.h > box.clientHeight - 14) b.h = box.clientHeight + 48 - b.y
      const pane = e.closest(PANE)
      // Alone it goes from one side of the window to the other. Of two conversations side by side each has its own.
      return [pane && all.length > 1 ? { ...place(pane), y: b.y, h: b.h } : { ...b, x: 0, w: box.clientWidth }]
    })
    /** On the band beside what stands there, or else in the corner, and never so wide that it would shine on words. Without room there is none. */
    const lamp = (w: number, h: number, words: Spot[] = []): { x: number; y: number; r: number } | null => {
      const e = box.querySelector(NOW)
      if (e) {
        const [now, pane] = [place(e), place(e.closest(PANE) ?? box)]
        const best = [[118, Math.min(112, now.h / 2)], [84, 74]].map(([in_, down]) => {
          const [x, y] = [pane.x + pane.w - in_, now.y + down]
          const free = words.map((b) => Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h)) - 6)
          return { x, y, r: Math.min(165, ...free) }
        }).sort((a, b) => b.r - a.r)[0]
        return best.r > 44 ? best : null
      }
      const [x, y] = [w - Math.min(112, w * 0.1), Math.min(112, h * 0.14)]
      const free = words.filter((b) => b.x + b.w < x && b.y < y + 120).map((b) => x - b.x - b.w - 6)
      return { x, y, r: Math.max(70, Math.min(180, w * 0.2, ...free)) }
    }

    const lay = () => {
      const [w, h] = [box.clientWidth, box.clientHeight]
      if (w < 2 || h < 2) return
      const theme = root.dataset.theme === "dark" ? "night" : "day"
      const [s, words, wide] = [spots(), lines(box), bands()]
      const now = JSON.stringify([w, h, theme, s, wide, words.map((b) => [b.x, b.y, b.w, b.h].map(Math.round))])
      if (now === laid) return
      laid = now
      if (!world || drawn !== theme) {
        try {
          world = new World(at, { kind: "house", theme, gap: GAP, k: LONG })
        } catch {
          return
        }
        drawn = theme
        mode = ""
        world.behind = 0.05
        world.life = new Life(world)
        world.size(w, h)
        root.dataset.dots = ""
        const l = lamp(w, h, s) ?? { x: w - 60, y: h * 0.3 }
        world.g = new Gecko(l.x - 60, l.y + 24, Math.min(LONG, (w * 0.16) / 100), -2.4)
        for (let i = 0; i < 26; i++) world.g.step(1 / 60, () => {})
        world.ink.onback = () => world?.settle()
      } else if (sized !== `${w} ${h}`) world.size(w, h)
      sized = `${w} ${h}`
      world.setBands(wide)
      world.lamps = [lamp(w, h, s) ?? []].flat()
      world.setClear(words, s)
      world.solid = s
      if (calm.matches || !document.hasFocus()) world.settle()
      else world.draw()
    }

    /**
     * It sits down to the right of the column, on a level with the line the agent is on. Left of it stand the hours, and the column
     * itself is for words. Without room at the side it sits below the line.
     */
    const beside = () => {
      const e = box.querySelector(WORK) ?? box
      const column = (e.closest(PANE) ?? box).querySelector("[data-field]")
      const [line, field] = [place(e), column ? place(column) : place(e)]
      const right = field.x + field.w
      return { ...line, x: 0, w: box.clientWidth - right > 130 ? right : box.clientWidth }
    }

    const live = () => {
      if (!world) return
      const working = box.querySelector(WORK)
      const next = working ? "work" : performance.now() - touched > TIRED ? "sleep" : "roam"
      if (next === mode) return
      mode = next
      if (next === "work") world.life.set("work", beside)
      else if (next === "sleep") world.life.set("sleep", () => { const l = lamp(box.clientWidth, box.clientHeight, spots()) ?? { x: box.clientWidth - 60, y: box.clientHeight * 0.3 }; return { x: l.x - 20, y: l.y + 24 } })
      else world.life.set("roam")
    }

    /** The band moves and grows with what stands on it, so it is looked after with every picture and not only now and then. */
    let stood = ""
    const follow = () => {
      if (!world || document.hidden) return
      const wide = bands()
      const now = wide.map((b) => [b.x, b.y, b.w, b.h].map(Math.round)).join()
      if (now === stood) return
      stood = now
      world.setBands(wide)
      if (calm.matches || !document.hasFocus()) lay()
      else world.draw()
    }

    const frame = (t: number) => {
      if (!running) return
      requestAnimationFrame(frame)
      follow()
      if (!world || document.hidden || calm.matches || !document.hasFocus()) return
      if (t - before < (mode === "sleep" ? 120 : 21)) return
      world.update(Math.min(0.034, (t - before) / 1000))
      world.draw()
      before = t
    }

    lay()
    requestAnimationFrame(frame)
    const again = setInterval(() => { lay(); live() }, 400)
    const wake = () => { touched = performance.now() }
    const kinds = ["pointermove", "keydown", "wheel"] as const
    // The words move under it: nobody has to wait for the next look round.
    let soon = 0
    const moved = () => { soon ||= window.setTimeout(() => { soon = 0; lay() }, 100) }
    box.addEventListener("scroll", moved, { capture: true, passive: true })
    for (const kind of kinds) addEventListener(kind, wake, { passive: true })
    const size = new ResizeObserver(lay)
    size.observe(box)
    return () => {
      running = false
      clearInterval(again)
      clearTimeout(soon)
      box.removeEventListener("scroll", moved, { capture: true })
      for (const kind of kinds) removeEventListener(kind, wake)
      size.disconnect()
    }
  }, [])
  return <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 size-full" />
}
