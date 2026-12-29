import type { TerminalSize } from '@fledgent/contracts'

// Everything about terminals that works without the large library that draws them, see xterm.ts.

export const scrollBar = 8
/** A run that only shows text has airy lines. A client draws boxes, and those need closed lines. */
export const looks = {
  log: { fontSize: 12.5, lineHeight: 1.35 },
  client: { fontSize: 13, lineHeight: 1.2 },
}
export const windows = navigator.userAgent.includes('Windows')

export const between = (least: number, n: number, most: number) => Math.min(most, Math.max(least, n))
/** The width of a letter and the height of a line. */
function letter(place: HTMLElement, look: keyof typeof looks) {
  const pen = document.createElement('canvas').getContext('2d')!
  const { fontSize, lineHeight } = looks[look]
  pen.font = `${fontSize}px ${getComputedStyle(place).getPropertyValue('--mono')}`
  const m = pen.measureText('W')
  // xterm's WebGL renderer rounds the glyph to device pixels before applying lineHeight.
  const dpr = devicePixelRatio
  const height = Math.ceil((m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) * dpr)
  const natural = m.width || 8
  const width = look === 'client' ? Math.floor(natural * dpr) / dpr : natural
  return {
    fontSize,
    width,
    height: Math.floor(height * lineHeight) / dpr || 18,
    spacing: width - natural,
  }
}

/** Conversations use the same cell size as the interactive client, including at fractional zoom. */
export const clientCell = (place: HTMLElement) => letter(place, 'client')
/**
 * The size of a terminal that will be as wide as `place`. A program that starts with it does not
 * have to lay out its first lines again.
 */
export function sizeFor(place: HTMLElement): TerminalSize {
  // The border and padding of .terminalBox take 20 pixels.
  const room = place.clientWidth - 20 - scrollBar
  return { cols: between(20, Math.floor(room / letter(place, 'log').width), 500), rows: 18 }
}
/** The size of a terminal for a client that has this many pixels. */
export function gridFor(place: HTMLElement, width: number, height: number): TerminalSize {
  const one = clientCell(place)
  return {
    cols: between(20, Math.floor((width - scrollBar) / one.width), 500),
    rows: between(4, Math.floor(height / one.height), 200),
  }
}

/** The page around the terminal uses these keys, so the terminal leaves them alone. */
export const pageKey = (e: KeyboardEvent) =>
  e.key === 'F6' ||
  (e.ctrlKey && e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.code === 'KeyF'))

/** Sends typed text in order. Requests run side by side, so one could overtake another. */
export function typist(send: (text: string) => Promise<unknown>) {
  let waiting = '',
    sending = false
  return async (text: string) => {
    waiting += text
    if (sending) return
    sending = true
    try {
      while (waiting) {
        let end = Math.min(waiting.length, 32768)
        // The two halves of an emoji belong together.
        if (end < waiting.length && /[\ud800-\udbff]/.test(waiting[end - 1])) end--
        const part = waiting.slice(0, end)
        waiting = waiting.slice(end)
        await send(part)
      }
    } catch {
      // The terminal is gone, and the page shows that.
      waiting = ''
    } finally {
      sending = false
    }
  }
}
