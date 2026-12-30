import type { TerminalSize } from '@fledgent/contracts'
import { FitAddon } from '@xterm/addon-fit'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { WebglAddon } from '@xterm/addon-webgl'
import { Terminal, type ITheme } from '@xterm/xterm'
import { onTheme } from '../theme/store'
import { namesIn } from './names'
import { save, saved } from './saved'
import { between, looks, scrollBar, windows } from './screen'

/**
 * The terminal uses the colors of the theme, see theme.css. Most programs choose theirs for a dark
 * terminal, so on a light one they are made darker where they could not be read.
 */
function colors(box: HTMLElement): { theme: ITheme; minimumContrastRatio: number } {
  const style = getComputedStyle(box)
  const color = (name: string) => style.getPropertyValue(name).trim()
  const theme = {
    background: color('--inset'),
    foreground: color('--body'),
    cursor: color('--accent'),
    cursorAccent: color('--inset'),
    selectionBackground: color('--accent-edge'),
    overviewRulerBorder: color('--inset'),
    scrollbarSliderBackground: color('--edge'),
    scrollbarSliderHoverBackground: color('--accent-edge'),
    scrollbarSliderActiveBackground: color('--accent-edge'),
    black: color('--shade'),
    brightBlack: color('--muted'),
    red: color('--danger'),
    brightRed: color('--danger'),
    green: color('--accent'),
    brightGreen: color('--accent-hi'),
    yellow: color('--caution'),
    brightYellow: color('--caution'),
    blue: color('--term-blue'),
    brightBlue: color('--term-blue'),
    magenta: color('--term-violet'),
    brightMagenta: color('--term-violet'),
    cyan: color('--wire'),
    brightCyan: color('--accent-hi'),
    white: color('--body'),
    brightWhite: color('--ink'),
  }
  return { theme, minimumContrastRatio: style.colorScheme === 'light' ? 4.5 : 1 }
}

/** Opens a web address outside the app, like any other link does. */
function visit(address: string) {
  if (!/^https?:\/\//i.test(address)) return
  const link = document.createElement('a')
  Object.assign(link, { href: address, target: '_blank', rel: 'noreferrer' })
  link.click()
}

/** A terminal without a place is kept this long for the next session. */
const kept = 60_000
type Made = ReturnType<typeof make>
let spare: { made: Made; timer: number } | undefined

function drop() {
  if (!spare) return
  clearTimeout(spare.timer)
  spare.made.screen.dispose()
  spare = undefined
}

/**
 * Puts a terminal into `place`. Making one takes longer than everything else that a click on a session
 * does, so the last one goes from session to session. It still shows the session before, and a full
 * reset (ESC c) has to come first. `close` gives it back. By then nothing may listen to it any more.
 */
export function openScreen(place: HTMLElement, look: keyof typeof looks) {
  const old = look === 'client' ? spare?.made : undefined
  if (old) {
    clearTimeout(spare!.timer)
    spare = undefined
    old.move(place)
  }
  const made = old ?? make(place, look)
  return {
    ...made,
    used: !!old,
    close() {
      if (look !== 'client' || spare || made.isTinted()) return made.screen.dispose()
      made.screen.element?.remove()
      // Another session often takes it at once. Else its rows can go.
      const timer = window.setTimeout(() => {
        made.screen.reset()
        if (spare) spare.timer = window.setTimeout(drop, kept)
      })
      spare = { made, timer }
    },
  }
}

/** The size of the last one that somebody worked in. The next one most likely gets the same. */
const sizeKey = 'fledgent-terminal-size'
function lastSize(): TerminalSize {
  const [cols, rows] = (saved(sizeKey) ?? '').split('x').map(Number)
  return { cols: between(20, cols || 120, 500), rows: between(4, rows || 40, 200) }
}

/** What most clients draw with: plain, bold and faint letters, and their lines and marks. */
const letters = () => {
  const plain = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).join('')
  return (
    [0, 1, 2].map((style) => `\x1b[0;${style}m${plain}\r\n`).join('') +
    '\x1b[0m─│╭╮╰╯┌┐└┘├┤━█▌▐▀▄•·●○⏺⎿✻✓✗❯›…'
  )
}
/**
 * Makes the terminal that the next session takes, with its size and its first letters: together they
 * take longer than the rest of the page. `look` is the class of the places it goes to.
 */
export function prepareScreen(look: string) {
  if (spare) return
  const place = document.createElement('div'),
    inner = document.createElement('div')
  // It draws only on the page. Nobody sees it there.
  place.className = look
  Object.assign(place.style, {
    position: 'fixed',
    inset: '0 auto auto 0',
    width: '900px',
    height: '300px',
    visibility: 'hidden',
  })
  place.dataset.client = 'any'
  place.inert = true
  place.append(inner)
  document.body.append(place)
  const made = make(inner, 'client')
  const { cols, rows } = lastSize()
  made.screen.resize(cols, rows)
  made.screen.write(letters())
  spare = { made, timer: window.setTimeout(drop, kept) }
  // A session that opens before this takes it from there.
  window.setTimeout(() => place.remove(), 500)
}

function make(first: HTMLElement, look: keyof typeof looks) {
  let place = first,
    tinted = false
  const screen = new Terminal({
    ...looks[look],
    ...colors(place),
    fontFamily: getComputedStyle(place).fontFamily,
    fontWeightBold: '600',
    scrollback: look === 'client' ? 10000 : 5000,
    overviewRuler: {},
    fastScrollSensitivity: 6,
    // The text for screen readers takes the place of input from emoji lists and dictation.
    screenReaderMode: look === 'log',
    allowProposedApi: true,
    linkHandler: { activate: (_, address) => visit(address) },
    // Windows wraps lines by itself and draws them again when the size changes.
    ...(windows && { windowsPty: { backend: 'conpty', buildNumber: 22621 } }),
  })
  const fit = new FitAddon()
  screen.loadAddon(fit)
  screen.loadAddon(new Unicode11Addon())
  screen.unicode.activeVersion = '11'
  screen.loadAddon(new WebLinksAddon((_, address) => visit(address)))
  screen.open(place)
  // The width of the scroll bar. Known from the start, there would also be a ruler for marks, which is
  // drawn again in a picture of its own after all output. Any other option makes it take effect.
  screen.options.overviewRuler!.width = scrollBar
  screen.options.fastScrollSensitivity = 5
  // It ends together with the terminal. Without a place there are no colors to be read.
  screen.loadAddon({
    activate() {},
    dispose: onTheme(() => (place.isConnected ? Object.assign(screen.options, colors(place)) : drop())),
  })
  if (look === 'client') screen.onResize(({ cols, rows }) => save(sizeKey, cols + 'x' + rows))
  // A reset does not take back the colors that a program has set.
  for (const code of [4, 10, 11, 12])
    screen.parser.registerOscHandler(code, (text) => {
      tinted ||= !text.endsWith('?')
      return false
    })
  // Without a graphics card, or with very many terminals, the browser draws the text itself.
  try {
    const card = new WebglAddon()
    card.onContextLoss(() => card.dispose())
    screen.loadAddon(card)
  } catch {}
  return {
    screen,
    /** Whether a program has changed what the colors stand for. */
    isTinted: () => tinted,
    move(to: HTMLElement) {
      place = to
      place.append(screen.element!)
      screen.options.disableStdin = false
      // Its picture is lost on the way.
      screen.refresh(0, screen.rows - 1)
    },
    /** The size that fills the place, if it is visible. */
    room(): TerminalSize | undefined {
      const size = fit.proposeDimensions()
      if (!size?.cols || !size.rows) return
      return { cols: between(20, size.cols, 500), rows: between(4, size.rows, 200) }
    },
  }
}

/**
 * Makes names in the text lead somewhere. `find` says what a name stands for, and most stand for
 * nothing. It is asked only for the line under the pointer.
 */
export function linkNames<Hit>(
  screen: Terminal,
  find: (name: string) => Hit | undefined,
  open: (hit: Hit, external: boolean) => void,
) {
  function activate(event: MouseEvent, address: string) {
    const hit = find(address)
    if (hit) open(hit, event.ctrlKey || event.metaKey)
  }
  // Clients can attach a local address directly to a label (OSC 8).
  screen.options.linkHandler = {
    allowNonHttpProtocols: true,
    activate(event, address) {
      if (/^https?:\/\//i.test(address)) visit(address)
      else activate(event, address)
    },
  }
  return screen.registerLinkProvider({
    provideLinks(y, done) {
      const { active } = screen.buffer
      // A long line goes on in the rows below.
      let first = y
      while (first > 1 && active.getLine(first - 1)?.isWrapped) first--
      let text = ''
      const places: { x: number; y: number }[] = []
      for (let row = first; row === first || active.getLine(row - 1)?.isWrapped; row++) {
        const line = active.getLine(row - 1)
        for (let x = 0; line && x < line.length; x++) {
          const cell = line.getCell(x)
          // The second half of a wide letter is empty.
          if (!cell?.getWidth()) continue
          const letters = cell.getChars() || ' '
          text += letters
          for (let i = 0; i < letters.length; i++) places.push({ x: x + 1, y: row })
        }
      }
      const links = namesIn(text).flatMap(({ name, at }) => {
        const hit = find(name),
          start = places[at],
          end = places[at + name.length - 1]
        if (!hit || !start || !end) return []
        return [{ range: { start, end }, text: name, activate }]
      })
      done(links.length ? links : undefined)
    },
  })
}
