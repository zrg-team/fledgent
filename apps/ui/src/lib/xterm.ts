import type { TerminalSize } from '@fledgent/contracts'
import { FitAddon } from '@xterm/addon-fit'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { WebglAddon } from '@xterm/addon-webgl'
import { Terminal, type ITheme } from '@xterm/xterm'
import { onTheme } from '../theme/store'
import { namesIn } from './names'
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

/** Puts an empty terminal into `place`. */
export function openScreen(place: HTMLElement, look: keyof typeof looks) {
  const screen = new Terminal({
    ...looks[look],
    ...colors(place),
    fontFamily: getComputedStyle(place).fontFamily,
    fontWeightBold: '600',
    scrollback: look === 'client' ? 10000 : 5000,
    // The width of the scroll bar.
    overviewRuler: { width: scrollBar },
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
  // It ends together with the terminal.
  screen.loadAddon({
    activate() {},
    dispose: onTheme(() => Object.assign(screen.options, colors(place))),
  })
  // Without a graphics card, or with very many terminals, the browser draws the text itself.
  try {
    const card = new WebglAddon()
    card.onContextLoss(() => card.dispose())
    screen.loadAddon(card)
  } catch {}
  return {
    screen,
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
