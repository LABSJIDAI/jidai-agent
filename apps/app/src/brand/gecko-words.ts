export type Spot = { x: number; y: number; w: number; h: number }

/** Two pieces belong to one line when they stand side by side and no further apart than two words. */
export function join(found: Spot[], next: Spot) {
  const last = found.at(-1)
  const beside = last && Math.abs(last.y + last.h / 2 - next.y - next.h / 2) < 6 && next.x < last.x + last.w + 16 && last.x < next.x + next.w + 16
  if (!last || !beside) return void found.push({ ...next })
  const [right, under] = [Math.max(last.x + last.w, next.x + next.w), Math.max(last.y + last.h, next.y + next.h)]
  last.x = Math.min(last.x, next.x)
  last.y = Math.min(last.y, next.y)
  last.w = right - last.x
  last.h = under - last.y
}

/** The lines of words that can be seen inside a box, measured from its corner. What is scrolled out of sight isn't there. */
export function lines(box: Element): Spot[] {
  const found: Spot[] = []
  const range = document.createRange()
  const o = box.getBoundingClientRect()
  const add = (b: DOMRect, [left, top, right, bottom]: number[]) => {
    const [x, y] = [Math.max(b.left, left), Math.max(b.top, top)]
    const [w, h] = [Math.min(b.right, right) - x, Math.min(b.bottom, bottom) - y]
    if (w > 1 && h > 1) join(found, { x: x - o.left, y: y - o.top, w, h })
  }
  const into = (e: Element, seen: number[]) => {
    for (const node of e.childNodes) {
      if (node instanceof Text) {
        if (!node.data.trim()) continue
        range.selectNodeContents(node)
        for (const b of range.getClientRects()) add(b, seen)
      } else if (node instanceof HTMLElement) {
        const b = node.getBoundingClientRect()
        // What somebody writes into a box can't be measured line by line.
        if (node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement) { add(b, seen); continue }
        // Without a size of its own it can still hold something that has one.
        if (b.width && b.height && (b.bottom < seen[1] || b.top > seen[3] || b.right < seen[0] || b.left > seen[2])) continue
        const cut = (node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1) && getComputedStyle(node).overflow !== "visible"
        into(node, cut ? [Math.max(seen[0], b.left), Math.max(seen[1], b.top), Math.min(seen[2], b.right), Math.min(seen[3], b.bottom)] : seen)
      } else if (node instanceof SVGElement) add(node.getBoundingClientRect(), seen)
    }
  }
  into(box, [o.left, o.top, o.right, o.bottom])
  return found
}
