import type { Spot } from "./gecko-words"

export class Gecko {
  constructor(x: number, y: number, k: number, angle: number)
  x: number
  y: number
  step(dt: number, wave: () => void): void
}
export class World {
  constructor(canvas: HTMLCanvasElement, options: { kind: "house" | "tokay"; theme: "night" | "day"; gap: number; k: number })
  behind: number
  g: Gecko
  life: Life
  lamps: { x: number; y: number; r: number }[]
  solid: Spot[]
  ink: { onback?: () => void }
  size(w: number, h: number): void
  setClear(lines: Spot[], rooms?: Spot[]): void
  /** The bands that are "now". */
  setBands(bands: Spot[]): void
  settle(): void
  update(dt: number): void
  draw(): void
}
export class Life {
  constructor(world: World)
  set(what: "roam"): void
  set(what: "sleep", where: () => { x: number; y: number }): void
  set(what: "work", where: () => Spot): void
}
