// Draws output with xterm.js, the terminal of the app, and says what there is to see. The same
// output drawn by fledgent-term has to look the same, also after more output and new sizes.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { eachLine } from './program.mjs'

const need = createRequire(path.resolve('apps/ui/package.json'))
const { Terminal } = need('@xterm/xterm'),
  { Unicode11Addon } = need('@xterm/addon-unicode11')
const program = path.resolve('dist/fledgent-term' + (process.platform === 'win32' ? '.exe' : ''))

/** A terminal like the one in Terminal.tsx. `windows` is for output that comes through ConPTY. */
export function terminal(cols, rows, windows = false) {
  const pty = windows && { windowsPty: { backend: 'conpty', buildNumber: 22621 } }
  const t = new Terminal({
    cols,
    rows,
    scrollback: 10000,
    allowProposedApi: true,
    logLevel: 'off',
    ...pty,
  })
  t.loadAddon(new Unicode11Addon())
  t.unicode.activeVersion = '11'
  // Each terminal counts its links in its own way, so they are compared by their address.
  const links = t._core._oscLinkService,
    register = links.registerLink.bind(links)
  t.links = new Map()
  links.registerLink = (link) => {
    const id = register(link)
    t.links.set(id, link.uri)
    return id
  }
  return t
}
/** Shows output, or changes the size when `part` is `[cols, rows]`. */
export function show(t, part) {
  if (typeof part === 'string') t._core.writeSync(part)
  else t.resize(...part)
}
/**
 * Shows what a page got from the app. A zero stands for a new size there. What does not follow the part
 * before it is a new picture, for a page that was too slow, and the page starts anew like the real one.
 */
export function draw(parts) {
  const t = terminal(parts[0].size.cols, parts[0].size.rows, process.platform === 'win32')
  let last = parts[0].from
  for (const { text, size, from, to } of parts) {
    if (from > last) t.reset()
    last = to
    if (size.cols !== t.cols || size.rows !== t.rows) t.resize(size.cols, size.rows)
    show(t, text)
  }
  return t
}
/** The rows as plain text, with those above the screen. */
export function rows(t) {
  const b = t.buffer.active
  return Array.from({ length: b.length }, (_, y) => b.getLine(y).translateToString(true))
}

// How xterm.js packs the styles of a letter into its two colours. The colour of an underline, its
// form and the link are somewhere else, and only count when a letter has `EXTENDED`.
const UNDERLINE = 0x10000000,
  EXTENDED = 0x10000000,
  /** Inverse, underline and strike, and the line above. They can be seen on an empty place too. */
  DRAWN = [0x94000000, 0x40000000],
  styles = ({ fg, bg }) => [(fg & ~UNDERLINE) >>> 26, (bg & ~EXTENDED) >>> 26].join('/')
const spare = terminal(4, 2).buffer.normal.getNullCell()
function color(value) {
  const kind = value & 0x3000000
  if (!kind) return '-'
  if (kind === 0x3000000) return '#' + (value & 0xffffff).toString(16)
  return (kind === 0x1000000 ? 'p' : 'x') + (value & 255)
}
function cell(t, line, x) {
  const c = line.loadCell(x, spare)
  const { fg, bg, extended } = c
  const more = bg & EXTENDED
  const under = fg & UNDERLINE ? (more && extended.underlineStyle) || 1 : 0
  const letter = c.content & 0x3fffff
  if (!letter && !(fg & DRAWN[0]) && !(bg & DRAWN[1])) return '_' + color(bg)
  return [
    c.getChars() || ' ',
    letter ? c.getWidth() : 1,
    color(fg),
    color(bg),
    styles(c),
    under,
    under && more ? color(extended.underlineColor) : '-',
    (more && extended.urlId && t.links.get(extended.urlId)) || '',
  ].join(' ')
}
function page(t, b, now) {
  const lines = []
  // The other page has nothing above it.
  const first = b === t._core.buffers.alt ? b.ybase : 0
  for (let y = first; y < b.lines.length; y++) {
    const line = b.lines.get(y)
    const cells = Array.from({ length: t.cols }, (_, x) => cell(t, line, x))
    // A plain empty letter at the edge is drawn, so that the cursor can wait behind it.
    if (now && y === b.ybase + b.y && b.x >= t.cols)
      cells.push(cells.pop().replace(/^ {2}1 - (\S+) 0\/0 0 - $/, '_$1'))
    while (cells.at(-1) === '_-') cells.pop()
    lines.push((line.isWrapped && y ? '+' : ' ') + cells.join(','))
  }
  const { fg, bg } = b.savedCurAttrData
  return {
    lines,
    above: b.ybase - first,
    region: [b.scrollTop, b.scrollBottom],
    tabs: Object.keys(b.tabs).filter((x) => b.tabs[x] && +x && x < t.cols),
    saved: [
      Math.min(b.savedX, t.cols - 1),
      Math.min(Math.max(b.savedY - b.ybase, 0), t.rows - 1),
      color(fg),
      color(bg),
      !!b.savedCharset,
    ],
    cursor: now && [Math.min(b.x, t.cols), b.y],
  }
}
/** All that can be seen now or that changes how later output is shown. */
export function state(t) {
  const {
    buffers,
    buffer,
    coreService,
    coreMouseService,
    optionsService,
    _charsetService,
    _inputHandler,
  } = t._core
  const pen = _inputHandler._curAttrData
  const { fg, bg, extended } = pen
  const more = bg & EXTENDED
  const { convertEol, cursorBlink } = optionsService.rawOptions
  return {
    normal: page(t, buffers.normal, buffer === buffers.normal),
    other: buffer === buffers.alt && page(t, buffers.alt, true),
    pen: [
      color(fg),
      color(bg),
      styles(pen),
      fg & UNDERLINE ? (more && extended.underlineStyle) || 1 : 0,
      color(extended.underlineColor),
      t.links.get(extended.urlId) ?? '',
    ],
    modes: {
      ...coreService.modes,
      ...coreService.decPrivateModes,
      hidden: coreService.isCursorHidden,
      mouse: coreMouseService.activeProtocol,
      encoding: coreMouseService.activeEncoding,
      convertEol,
      cursorBlink,
    },
    letters: [_charsetService.glevel, Object.values(_charsetService.charset ?? {}).join('')],
  }
}

/**
 * xterm.js can hold something that nobody sees and that shows up later. No output could bring it
 * back, so such a terminal is not compared.
 */
export function hides(t) {
  const { buffers, buffer: now } = t._core
  const { normal, alt } = buffers
  const { extended, bg } = t._core._inputHandler._curAttrData
  const edge = t.cols - 1,
    line = now.lines.get(now.ybase + now.y)
  const half = (b) =>
    Array.from({ length: b.lines.length }, (_, y) => b.lines.get(y)).some((x) => x.getWidth(edge) === 2)
  return (
    // A link that has ended, but comes back with the next underline.
    (extended.urlId && !(bg & EXTENDED)) ||
    // The rest of a long row whose start is gone.
    [normal, now].some((b) => b.lines.get(0).isWrapped) ||
    // A cursor that waits behind an empty place.
    (now.x > edge && !line.hasContent(edge) && line.getWidth(edge)) ||
    // A saved place that has left the screen.
    (normal.savedY && normal.savedY < normal.ybase) ||
    [normal, alt].some((b) => b.savedY - b.ybase >= t.rows) ||
    // What a new size leaves of the other page, and half of a wide letter.
    (alt.lines.length && (alt.lines.maxLength !== t.rows || alt.lines.get(0).length > t.cols)) ||
    [normal, alt].some(half)
  )
}

/** Asks fledgent-term for the output that draws a picture again on an empty terminal. */
export function sketches(t) {
  const child = spawn(program, [], { stdio: ['pipe', 'pipe', 'inherit'] })
  const open = []
  eachLine(child.stdout, (line) => open.shift()(JSON.parse(line)))
  child.on('exit', (code) => open.splice(0).forEach((done) => done({ error: 'ended with ' + code })))
  t.after(() => child.kill())
  return (cols, rows, windows, shown) =>
    new Promise((done) => {
      open.push(done)
      child.stdin.write(JSON.stringify({ cols, rows, windows, shown }) + '\n')
    })
}
