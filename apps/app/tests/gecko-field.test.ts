import { describe, expect, test } from "bun:test";

import { Gecko, Life, World } from "../src/brand/gecko.js";
import { join, type Spot } from "../src/brand/gecko-words";

const room = { x: 200, y: 100, w: 600, h: 400 };
const lines = [{ x: 200, y: 110, w: 420, h: 20 }, { x: 200, y: 460, w: 500, h: 20 }];

function field(theme: "night" | "day") {
  const world: any = new World(null as never, { kind: "house", theme, gap: 4, k: 0.95, mute: true } as never);
  world.dots = [];
  world.ink.dot = (...dot: unknown[]) => world.dots.push(dot);
  world.g = new Gecko(900, 550, 0.95, 0);
  world.size(1000, 600);
  world.setClear(lines, [room]);
  return world;
}

describe("the field behind words", () => {
  for (const theme of ["night", "day"] as const) {
    test(`only the lines are kept calm, and what passes behind them stays to be seen (${theme})`, () => {
      const world = field(theme);
      expect(world.maskAt(400, 120)).toBeGreaterThan(0.35);
      expect(world.maskAt(400, 120)).toBeLessThan(0.7);
      // Between the lines and at the edge of the block nothing changes: no square stands out from the ground.
      expect(world.maskAt(400, 300)).toBe(1);
      expect(world.maskAt(796, 300)).toBe(1);
      // It still looks for a place outside of the block.
      expect(world.freeAt(400, 300)).toBeLessThan(0.2);
      expect(world.freeAt(900, 300)).toBe(1);
    });

    test(`words over the animal can be read (${theme})`, () => {
      const world = field(theme);
      const text = theme === "night" ? [0xee, 0xf1, 0xff] : [0x10, 0x17, 0x35];
      const ground = theme === "night" ? [0x0c, 0x11, 0x30] : [0xf4, 0xf6, 0xfb];
      const light = (rgb: number[]) => {
        const [r, g, b] = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      let least = 99;
      for (const angle of [0, 0.7, 1.6, 2.6]) {
        world.g = new Gecko(400, 120, 0.95, angle);
        for (let i = 0; i < 60; i++) world.update(1 / 600);
        world.dots = [];
        world.draw();
        for (const [x, y, , colour, alpha] of world.dots) {
          if (x < 200 || x > 620 || y < 110 || y > 130) continue;
          const over = ground.map((v, n) => v / 255 + (colour[n] - v / 255) * alpha);
          const [a, b] = [light(text.map((v) => v / 255)), light(over)].sort((a, b) => b - a);
          least = Math.min(least, (a + 0.05) / (b + 0.05));
        }
      }
      expect(least).toBeLessThan(18);
      expect(least).toBeGreaterThan(4.5);
    });

    test(`on the band as well, and its edges are rows of dots (${theme})`, () => {
      const world = field(theme);
      world.setBands([{ x: 0, y: 81, w: 1000, h: 119 }]);
      for (let i = 0; i < 40; i++) world.update(1 / 30);
      const blue = theme === "night" ? [0x2f, 0x50, 0xc4] : [0x27, 0x47, 0xb8];
      const light = (rgb: number[]) => {
        const [r, g, b] = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      let least = 99;
      for (const angle of [0, 0.7, 1.6, 2.6]) {
        world.g = new Gecko(400, 120, 0.95, angle);
        for (let i = 0; i < 60; i++) world.update(1 / 600);
        world.dots = [];
        world.draw();
        for (const [x, y, , colour, alpha] of world.dots) {
          if (x < 200 || x > 620 || y < 110 || y > 130) continue;
          least = Math.min(least, 1.05 / (light(blue.map((v, n) => v / 255 + (colour[n] - v / 255) * alpha)) + 0.05));
        }
      }
      expect(least).toBeGreaterThan(4.5);
      // From the band outwards they get smaller, and further out the ground is as it was.
      const [band] = world.bands;
      world.g = new Gecko(900, 550, 0.95, 0);
      for (let i = 0; i < 60; i++) world.update(1 / 30);
      const row = (n: number) => { const j = Math.round((band.y - n * 8 - 4 - world.oy) / 4); return Math.max(...[...Array(world.nx).keys()].map((i) => world.tr[j * world.nx + i])); };
      const rows = [0, 1, 2, 3, 4, 5].map(row);
      expect(rows.slice(0, 5)).toEqual([...rows.slice(0, 5)].sort((a, b) => b - a));
      expect(rows[0]).toBeGreaterThan(5);
      expect(rows[5]).toBeLessThan(1);
    });

    test(`the animal is whole behind a line (${theme})`, () => {
      const world = field(theme);
      const most = (y: number) => {
        world.g = new Gecko(400, y, 0.95, 0);
        world.update(0);
        return Math.max(...world.tr);
      };
      const ground = world.base();
      expect(most(120) - ground).toBeGreaterThan((most(300) - ground) / 2);
    });
  }
});

test("pieces of one line are one line, and two lines stay two", () => {
  const found: Spot[] = [];
  for (const [x, y, w] of [[10, 10, 40], [54, 11, 30], [10, 34, 80], [300, 34, 20]]) join(found, { x, y, w, h: 18 });
  expect(found).toEqual([{ x: 10, y: 10, w: 74, h: 19 }, { x: 10, y: 34, w: 80, h: 18 }, { x: 300, y: 34, w: 20, h: 18 }]);
});

test("at work it sits beside the column and not on the words, and below the line where there is no room", () => {
  const world = field("day");
  world.solid = [];
  const life: any = new Life(world);
  // From the left edge of the window to the right edge of the column.
  expect(life.beside({ x: 0, y: 200, w: 800, h: 30 }).x).toBeGreaterThan(820);
  const below = life.beside({ x: 0, y: 200, w: 1000, h: 30 });
  expect(below.y).toBeGreaterThan(230);
});
