import { clientFacts, type Client } from '@fledgent/contracts'
import type { Terminal as Screen } from '@xterm/xterm'
import { useEffect, useRef, useState } from 'react'
import { localizeSample } from '../demo/localize'
import { useI18n } from '../i18n/I18nProvider'
import { onBeat } from '../lib/calm'
import { pageKey, typist, windows } from '../lib/screen'
import { untilSeen } from '../lib/sight'
import { newest } from '../lib/picture'
import { linkNames, openScreen, prepareScreen } from '../lib/xterm'
import { demo, terminal } from '../services/api'
import { Notice } from './Notice'

/** Dragging an edge changes the size many times. The program hears only where it ends. */
const settled = 90

/** The session before is still to be seen until the new one is there, but not longer than this. */
const patience = 80
/** The older rows of a long session come after this. */
const later = 500
/** Whoever has typed in this time sees every change at once. Else a working client keeps to the beat. */
const typing = 1000
const piece = 32_768

/**
 * New output is asked for when the last one can be drawn. A window that nobody sees draws nothing,
 * so its terminals cost nothing. When it is seen again, they get the picture as it is then.
 */
const drawn = () => untilSeen().then(() => new Promise((done) => requestAnimationFrame(done)))

/** Makes a terminal for the page that is about to open, when the page has nothing else to do. */
export const prepare = () => requestIdleCallback(() => prepareScreen('terminalBox'), { timeout: 200 })

function isEmpty({ buffer: { active } }: Screen) {
  for (let i = 0; i < active.length; i++) if (active.getLine(i)?.translateToString(true)) return false
  return true
}

/**
 * Shows the terminal `id` of the service and passes on what is typed. It starts with the picture
 * as it is now and the rows above it, so a page can be left and opened again. `ended` is called at the end,
 * with whether there is anything to see.
 * With `client` the user works in it: it fills its place and gets every key that a client uses. So
 * does a `shell`, which gets everything as it is typed.
 */
export function TerminalScreen<Hit>({
  id,
  label,
  client,
  shell = false,
  active = false,
  hidden = false,
  files,
  ended,
}: {
  id: string
  label: string
  client?: Client
  shell?: boolean
  /** The keyboard goes to this one. */
  active?: boolean
  /** It goes on without being seen, so it is there at once when it is needed again. */
  hidden?: boolean
  /** Names of files in the text that lead to them. */
  files?: {
    find: (name: string, image?: number) => Hit | undefined
    open: (hit: Hit, external: boolean) => void
  }
  ended?: (empty: boolean) => void
}) {
  const { t } = useI18n()
  const box = useRef<HTMLDivElement>(null)
  const shown = useRef<Screen>(null)
  const finish = useRef(ended)
  finish.current = ended
  const names = useRef(files)
  names.current = files
  const [lost, setLost] = useState(false),
    [ready, setReady] = useState(false)
  const works = !!client || shell

  useEffect(() => {
    const place = box.current!
    const { screen, room, used, close } = openScreen(place, works ? 'client' : 'log')
    shown.current = screen
    // A reused screen still has to replay this session before onData can accept input.
    setReady(false)
    const links = linkNames(
      screen,
      (name, image) => names.current?.find(name, image),
      (hit, outside) => names.current?.open(hit, outside),
      client && clientFacts[client].look.imageLabel,
    )
    let alive = true,
      open = true,
      // Questions in the old output were answered when they were asked.
      old = true,
      typed = -typing,
      /** Goes up when the output is read from the start again. */
      round = 0,
      /** Only the last rows are there. */
      short = false,
      rest = 0
    const type = typist((text) => terminal.write(id, text))
    const blank = used ? window.setTimeout(() => screen.reset(), patience) : 0

    const keys = screen.onData((text) => {
      typed = performance.now()
      if (open && !old) void type(text)
    })
    screen.attachCustomKeyEventHandler((e) => {
      if (pageKey(e)) return false
      const ctrl = e.ctrlKey || e.metaKey,
        key = e.key.toLowerCase()
      // The browser copies and pastes. Without a selection, Ctrl+C interrupts.
      if (ctrl && !e.altKey && (key === 'v' || (key === 'c' && screen.hasSelection()))) return false
      // Where nobody works, the keyboard must be able to leave the terminal.
      if (e.key === 'Tab') return works
      if (client && e.key === 'Enter' && e.shiftKey) {
        // Terminals send the same for both, so a new line is sent the way clients know it.
        if (e.type === 'keydown') void type('\x1b\r')
        e.preventDefault()
        return false
      }
      return true
    })
    /** A picture cannot be typed. The client takes it from the clipboard when it is told to. */
    function paste(e: ClipboardEvent) {
      const { types = [] } = e.clipboardData ?? {}
      if (!client || types.includes('text/plain') || !types.includes('Files')) return
      e.preventDefault()
      e.stopPropagation()
      void type((windows && clientFacts[client].picture) || '\x16')
    }
    place.addEventListener('paste', paste, true)
    /** Gets the rows above, too. */
    function whole() {
      if (!short) return
      clearTimeout(rest)
      // It would take away what is marked.
      if (screen.hasSelection()) {
        rest = window.setTimeout(whole, later)
        return
      }
      short = false
      void follow().catch(fail)
    }
    place.addEventListener('wheel', whole, { passive: true })
    /** In pieces, so that the page can do something else in between. */
    function write(text: string) {
      let at = 0
      for (; text.length - at > piece; at += piece) screen.write(text.slice(at, at + piece))
      return new Promise<void>((done) => screen.write(text.slice(at), done))
    }
    /**
     * The output is laid out for the size of the real terminal, so a new size goes there first
     * and comes back with the output. Only text that is complete can be laid out again here.
     */
    let asked = '',
      timer = 0
    function fit() {
      const size = room()
      if (!size) return
      if (!open) return screen.resize(size.cols, size.rows)
      if (asked === size.cols + 'x' + size.rows) return
      asked = size.cols + 'x' + size.rows
      terminal.resize(id, size).catch(() => {})
    }
    const sizes = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = window.setTimeout(fit, settled)
    })
    sizes.observe(place)

    async function follow() {
      const mine = ++round,
        goes = () => alive && mine === round
      let from = 0
      while (goes()) {
        const part = await terminal.read(id, from).catch((e) => {
          if (goes()) throw e
        })
        if (!part || !goes()) return
        const { cols, rows } = part.size,
          again = !from || part.from > from
        if (!again && !part.more && performance.now() - typed > typing) await onBeat()
        if (!goes()) return
        let text = demo ? localizeSample(part.text, t) : part.text
        // The picture as it is now. Someone who reads in the rows above stays where they are.
        const { viewportY, baseY } = screen.buffer.active,
          stays = again && !old && viewportY < baseY,
          // The rows above those that were there from the start.
          grows = mine > 1 && !from
        if (again) {
          clearTimeout(blank)
          const all = text
          if (old && works && !part.ended) text = newest(text, rows)
          short = text !== all
          // Rows that are about to go do not have to be laid out again.
          if (cols !== screen.cols || rows !== screen.rows) screen.reset()
          text = text.length > piece ? '\x1bc\x1b[?2026h' + text + '\x1b[?2026l' : '\x1bc' + text
        }
        screen.resize(cols, rows)
        await write(text)
        if (!goes()) return
        if (stays) screen.scrollToLine(viewportY + (grows ? screen.buffer.active.baseY - baseY : 0))
        if (again && short) rest = window.setTimeout(whole, later)
        if (!from) asked = cols + 'x' + rows
        from = part.to
        // The library draws a wrong cursor on a screen without any text, so that one stays hidden.
        const empty = part.ended && isEmpty(screen)
        if (old && !part.more) {
          old = false
          setReady(!empty)
          fit()
          // The keyboard was here before the page knew that the client wants to hear about it.
          // A client that thinks nobody is there hides its cursor.
          if (screen.modes.sendFocusMode && document.activeElement === screen.textarea)
            void type('\x1b[I')
        }
        if (!part.ended) {
          await drawn()
          continue
        }
        open = false
        screen.options.disableStdin = true
        await write('\x1b[?25l')
        if (!alive) return
        fit()
        finish.current?.(empty)
        return
      }
    }
    function fail() {
      open = false
      if (!alive) return
      setLost(true)
      finish.current?.(true)
    }
    follow().catch(fail)
    return () => {
      alive = false
      for (const waits of [timer, blank, rest]) clearTimeout(waits)
      place.removeEventListener('paste', paste, true)
      place.removeEventListener('wheel', whole)
      sizes.disconnect()
      keys.dispose()
      links.dispose()
      screen.attachCustomKeyEventHandler(() => true)
      shown.current = null
      close()
    }
  }, [id, client, works])

  useEffect(() => {
    if (active) shown.current?.focus()
  }, [active, id])

  return (
    <>
      <div
        className="terminalBox"
        hidden={hidden}
        role="group"
        aria-label={label}
        data-client={client ?? (shell ? 'shell' : undefined)}
        data-ready={ready}
        // Escape belongs to the program. On the page around it, it would go back.
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div ref={box} />
      </div>
      {lost && <Notice kind="warn">{t('studio.terminalLost')}</Notice>}
    </>
  )
}
