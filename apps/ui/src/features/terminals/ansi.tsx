import type { CSSProperties, ReactNode } from 'react'

/** The sixteen colors of the terminal, in the same order as in lib/screen.ts. */
const palette = [
  'shade',
  'danger',
  'accent',
  'caution',
  'term-blue',
  'term-violet',
  'wire',
  'body',
  'muted',
  'danger',
  'accent-hi',
  'caution',
  'term-blue',
  'term-violet',
  'accent-hi',
  'ink',
]
function color(n: number) {
  if (palette[n]) return 'var(--' + palette[n] + ')'
  if (!Number.isInteger(n) || n < 16 || n > 255) return
  // The 256-color palette continues with a 6 by 6 by 6 cube and a gray ramp.
  const level = (v: number) => (v ? 55 + 40 * v : 0)
  const cube = (by: number) => level(Math.floor((n - 16) / by) % 6)
  const gray = 8 + 10 * (n - 232)
  return 'rgb(' + (n < 232 ? [cube(36), cube(6), cube(1)] : [gray, gray, gray]).join(',') + ')'
}

/** SGR (Select Graphic Rendition) changes the style until another such instruction. */
function change(previous: CSSProperties, params: string) {
  let style = { ...previous }
  const codes = params.split(';').map(Number)
  for (let i = 0; i < codes.length; i++) {
    const n = codes[i]
    if (!n) style = {}
    else if (n === 1) style.fontWeight = 600
    else if (n === 2) style.opacity = 0.6
    else if (n === 3) style.fontStyle = 'italic'
    else if (n === 4) style.textDecoration = 'underline'
    else if (n === 22) {
      delete style.fontWeight
      delete style.opacity
    } else if (n === 23) delete style.fontStyle
    else if (n === 24) delete style.textDecoration
    else if (n === 39) delete style.color
    else if (n === 49) delete style.backgroundColor
    else if (n >= 30 && n <= 37) style.color = color(n - 30)
    else if (n >= 40 && n <= 47) style.backgroundColor = color(n - 40)
    else if (n >= 90 && n <= 97) style.color = color(n - 90 + 8)
    else if (n >= 100 && n <= 107) style.backgroundColor = color(n - 100 + 8)
    else if (n === 38 || n === 48) {
      const key = n === 38 ? 'color' : 'backgroundColor'
      const mode = codes[++i]
      if (mode === 5) style[key] = color(codes[++i])
      if (mode === 2) {
        const rgb = codes.slice(i + 1, i + 4)
        if (rgb.length === 3 && rgb.every((x) => x <= 255)) style[key] = 'rgb(' + rgb.join(',') + ')'
        i += 3
      }
    }
  }
  return style
}

// Consume whole control strings (titles, link addresses, etc.) and CSI sequences. Only SGR
// and line breaks affect the text. Never execute an escape sequence from the session log.
const control =
  /(?:\x1b[\]PX^_]|[\x90\x98\x9d-\x9f])[\s\S]*?(?:\x07|\x1b\\|\x9c|$)|(?:\x1b\[|\x9b)([0-?]*)[ -/]*([@-~]|$)|\x1b[ -/]*[0-~]?|\r\n|[\x00-\x08\x0a-\x1f\x7f-\x9f]/g

/** A result can be folded after any line, even if the next one continues in the same color. */
export function outputLines(text: string): ReactNode[] {
  text = text.trimEnd()
  if (!/[\x00-\x08\x0b-\x1f\x7f-\x9f]/.test(text)) return text ? text.split('\n') : []
  const lines: ReactNode[] = []
  let style: CSSProperties = {},
    line: ReactNode[] = [],
    at = 0,
    replace = false
  function write(part: string) {
    if (!part) return
    // A progress report often writes a new line over the old one.
    if (replace) line = []
    replace = false
    line.push(
      Object.keys(style).length ? (
        <span key={at} style={style}>
          {part}
        </span>
      ) : (
        part
      ),
    )
  }
  for (const match of text.matchAll(control)) {
    const [seq, params, action] = match
    write(text.slice(at, match.index))
    at = match.index + seq.length
    if (seq === '\n' || seq === '\r\n') {
      lines.push(line.length ? line : '')
      line = []
      replace = false
    } else if (seq === '\r') replace = true
    else if (action === 'K' && (replace || params === '2')) line = []
    else if (action === 'm' && /^[\d;]*$/.test(params)) style = change(style, params)
  }
  write(text.slice(at))
  if (line.length) lines.push(line)
  // Even after a final newline the terminal may have received a reset or a cursor instruction.
  while (lines.at(-1) === '') lines.pop()
  return lines
}
