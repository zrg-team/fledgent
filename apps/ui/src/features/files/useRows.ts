import { useVirtualizer } from '@tanstack/react-virtual'
import { useReducer, useRef } from 'react'

/** Measure blocks, not individual lines. Even a million rows need only a few thousand
 * measurements. Beyond the browser's layout limit map the extra rows onto the scrollbar. */
const block = 16
const limit = 320_000
export function useRows(count: number, height: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [, update] = useReducer((n) => n + 1, 0)
  const length = Math.min(count, limit)
  const virtual = useVirtualizer({
    count: Math.ceil(length / block),
    getScrollElement: () => ref.current,
    estimateSize: () => height * block,
    overscan: 1,
  })
  const pixels = length * height
  const room = virtual.scrollRect?.height ?? 0
  const extra = count - length
  const fraction = Math.max(0, Math.min(1, (virtual.scrollOffset ?? 0) / Math.max(1, pixels - room)))
  const shift = Math.round(extra * fraction)
  const rows: { index: number; top: number }[] = []
  for (const item of virtual.getVirtualItems()) {
    const first = item.index * block
    for (let n = first; n < Math.min(first + block, length); n++)
      rows.push({ index: n + shift, top: n * height })
  }
  function scroll(index: number, center = false) {
    const el = ref.current
    if (!el) return
    const top = (index - shift) * height - el.scrollTop
    if (!center && top >= 0 && top + height <= el.clientHeight) return
    const y =
      index * height - (center ? (el.clientHeight - height) / 2 : top < 0 ? 0 : el.clientHeight - height)
    virtual.scrollToOffset(
      (y * Math.max(0, pixels - el.clientHeight)) / Math.max(1, count * height - el.clientHeight),
    )
  }
  return { ref, rows, pixels, scroll, onScroll: extra ? () => update() : undefined }
}
