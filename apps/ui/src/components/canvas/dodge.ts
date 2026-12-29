import type { Box, Point } from './camera'

const ways: Point[] = [
  { x: 0, y: 1 },
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: -1, y: 0 },
]
/**
 * The shortest way, straight in one direction, on which a node gets clear of everything that has its
 * place already. A node that takes others along has several `parts`.
 */
export function dodge(parts: Box[], placed: Box[], gap: number): Point {
  // Half a pixel is what is left over from sizes with a fraction.
  const near = gap - 0.5
  let best = { x: 0, y: 0 },
    least = Infinity
  for (const { x, y } of ways) {
    let by = 0
    // Each step gets past something, so it ends.
    for (let more = 1; more > 0 && by < least; by += more) {
      more = 0
      for (const p of parts)
        for (const o of placed) {
          const left = p.left + x * by,
            right = p.right + x * by,
            top = p.top + y * by,
            bottom = p.bottom + y * by
          if (left >= o.right + near || right <= o.left - near) continue
          if (top >= o.bottom + near || bottom <= o.top - near) continue
          const past = y
            ? y > 0
              ? o.bottom - top
              : bottom - o.top
            : x > 0
              ? o.right - left
              : right - o.left
          more = Math.max(more, past + gap)
        }
    }
    if (by < least) {
      least = by
      best = { x: x * by || 0, y: y * by || 0 }
    }
  }
  return best
}
