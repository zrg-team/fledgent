import type { OpenShell, Shell } from '@fledgent/contracts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { findFile, type Hit } from '../../lib/names'
import { save, saved } from '../../lib/saved'
import { between, gridFor } from '../../lib/screen'
import { unseen } from '../../lib/sight'
import { useSteady } from '../../lib/useSteady'
import { demo, files, finder, preview, terminal } from '../../services/api'

const openKey = 'fledgent-shells-open',
  heightKey = 'fledgent-shells-height',
  typeKey = 'fledgent-shells-type'
/** Lower than this, a prompt and what it answers do not fit. */
const lowest = 140
/** What was there at the last visit of a project, so that nothing jumps when it opens again. */
const known = new Map<string, { list: OpenShell[]; at?: string }>()
let kindsNow: Shell[] = []

/** What the page around the terminals can do for them. */
type Page = {
  root: string
  /** How wide they are. */
  width: () => number
  pick: (path: string, line?: number) => void
  fail: (error: unknown) => void
}

/**
 * The terminals of a project that somebody works in themselves. They go on when the page is left,
 * and when the app is closed. None starts by itself.
 */
export function useShells(id: string, page: Page) {
  const { locale } = useI18n()
  const [now, set] = useState<{ list: OpenShell[]; at?: string }>(() => known.get(id) ?? { list: [] })
  const [wanted, want] = useState(() => saved(openKey) === 'yes')
  const [kinds, offer] = useState(kindsNow)
  const [height, size] = useState(() => Number(saved(heightKey)) || 280)
  const [full, fill] = useState(false)
  /** Whether the keyboard goes to a terminal that appears. Opening the page does not take it. */
  const [typing, type] = useState(false)
  const box = useRef<HTMLElement>(null),
    left = useRef(false),
    round = useRef(0)
  const { list } = now
  const at = list.find((x) => x.id === now.at) ?? list.at(-1)
  const open = wanted && !!at
  useEffect(() => void known.set(id, now), [id, now])
  useLayoutEffect(() => {
    left.current = false
    return () => {
      left.current = true
    }
  }, [])

  const acts = useSteady({
    /** Only the answer to the newest question counts. */
    async look(at?: string) {
      const mine = ++round.current
      const list = await terminal.shells(id)
      if (!left.current && mine === round.current) set((old) => ({ list, at: at ?? old.at }))
    },
    async kinds() {
      kindsNow = await terminal.shellKinds()
      if (!left.current) offer(kindsNow)
      return kindsNow
    },
    show(on: boolean) {
      want(on)
      if (!on) fill(false)
      save(openKey, on ? 'yes' : 'no')
    },
    /** Starts one of this kind, or else of the kind that was started last. */
    async start(kind?: string, folder?: string) {
      try {
        const all = kinds.length ? kinds : await acts.kinds()
        const shell = kind ?? usual(all)?.id
        if (!shell || !box.current) return
        // The same space as below, without its padding.
        const room = gridFor(box.current, page.width() - 18, height - 54)
        const made = await terminal.startShell({ agent: id, shell, size: room, folder })
        save(typeKey, shell)
        type(true)
        acts.show(true)
        await acts.look(made)
      } catch (error) {
        page.fail(error)
      }
    },
    choose(id: string) {
      type(true)
      set((old) => ({ ...old, at: id }))
      acts.show(true)
      acts.focus()
    },
    /** Moves the keyboard there. One that is about to appear takes it by itself. */
    focus() {
      requestAnimationFrame(() => box.current?.querySelector('textarea')?.focus({ preventScroll: true }))
    },
    /** Shows the terminals, or goes there. Whoever is there leaves them, and they are hidden. */
    toggle() {
      const inside = !!box.current?.querySelector('.terminalBox')?.contains(document.activeElement)
      if (open && inside) {
        acts.show(false)
        return true
      }
      type(true)
      if (list.length) acts.show(true)
      else void acts.start()
      acts.focus()
      return false
    },
    async close(id: string) {
      const place = list.findIndex((x) => x.id === id)
      const next = id === at?.id ? (list[place + 1] ?? list[place - 1])?.id : at?.id
      // It is gone at once. What runs in it can take a moment to end.
      round.current++
      set({ list: list.filter((x) => x.id !== id), at: next })
      if (list.length === 1) fill(false)
      else acts.focus()
      try {
        await terminal.close(id)
      } catch (error) {
        page.fail(error)
      }
      void acts.look().catch(() => {})
    },
    resize(next: number) {
      const most = (box.current?.parentElement?.clientHeight ?? innerHeight) * 0.8
      size(Math.round(between(lowest, next, most)))
    },
    /** Its shell has ended. The keyboard goes on in the next one only when it was in this one. */
    ended() {
      type(!!box.current?.contains(document.activeElement))
      void acts.look().catch(() => {})
    },
    find: (name: string) => findFile([], name, page.root, {}),
    /** Opens a file that the text names. */
    async follow(hit: Hit, outside: boolean) {
      if (!hit.path) return
      try {
        const path = await placeOf(id, hit.path)
        if (outside) await preview.show(id, path, 'program', locale)
        else page.pick(path, hit.line)
      } catch (error) {
        page.fail(error)
      }
    },
  })

  useEffect(() => {
    void acts.look().catch(page.fail)
    void acts.kinds().catch(page.fail)
  }, [acts, id])
  // Dragging the edge changes it many times.
  useEffect(() => {
    const timer = setTimeout(() => save(heightKey, String(height)), 300)
    return () => clearTimeout(timer)
  }, [height])
  // Another window can close one or start one, and one that is not shown can end.
  const some = !!list.length
  useEffect(() => {
    if (demo) return
    const look = () => void (unseen() || acts.look().catch(() => {}))
    const timer = some ? window.setInterval(look, 5000) : 0
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [acts, some])
  return {
    ...{ box, list, at, open, kinds, height, typing, acts },
    full: open && full,
    fill,
    usual: usual(kinds),
  }
}
export type Shells = ReturnType<typeof useShells>

/** The kind that was started last, or else the best one of this computer. */
const usual = (all: Shell[]) => all.find((x) => x.id === saved(typeKey)) ?? all[0]

/**
 * The file of this project that a path in a terminal means. Most are as seen from the folder of the
 * project. The shell can have gone to another one, and then only the end of the path is known.
 */
async function placeOf(id: string, path: string) {
  try {
    return (await files.open(id, path)).path
  } catch (error) {
    const { list } = await finder.files({ text: path, project: id, count: 20 })
    const ends = list.filter((x) => ('/' + x.path).endsWith('/' + path))
    if (!ends.length) throw error
    return ends.reduce((a, b) => (b.path.length < a.path.length ? b : a)).path
  }
}
