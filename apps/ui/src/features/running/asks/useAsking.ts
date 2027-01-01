import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { CanvasBoard } from '../../../components/canvas/board'
import type { Session } from '../model'
import type { Selection } from '../nodes'
import { isStill, watchMap } from '../useAnchor'
import { askersOf, dropDraft, type Asker } from './model'

/** What the user has put away. The line on the card brings it back. */
const away = new Set<string>()
/** Just answered. The next look no longer has it, unless the client did not take the answer. */
const sent = new Set<string>()
const patience = 10000

export type Asking = {
  /** Without the questions that were just answered. */
  sessions?: Session[]
  list: Asker[]
  /** Those that can open at their nodes by themselves. */
  open: Asker[]
  /** Its question was asked for, so the map goes to it. Each wish is a new object. */
  wish?: { id: string }
  /** Shows the question of a session. */
  show: (id: string) => void
  /** Shows the one after this session, or after the last one. */
  next: (after?: string) => void
  /** Puts away all that are asked now. A new one shows up again. */
  hide: () => void
  done: (ask: string) => void
}

/** What the sessions ask, and what the user has said about it on this page. */
export function useAsking(all: Session[] | undefined, sel: Selection | undefined): Asking {
  const [turn, again] = useReducer((n: number) => n + 1, 0)
  const [wish, want] = useState<{ id: string }>()
  const sessions = useMemo(
    () =>
      all?.some((s) => s.asks && sent.has(s.asks.id))
        ? all.map((s) => (s.asks && sent.has(s.asks.id) ? { ...s, asks: undefined } : s))
        : all,
    [all, turn],
  )
  const list = useMemo(() => askersOf(sessions ?? []), [sessions])
  // The details of a session show its question themselves.
  const beside = sel?.pane === 'session' && list.some((s) => s.id === sel.id)
  const open = useMemo(
    () => (beside ? [] : list.filter((s) => !away.has(s.asks.id))),
    [list, beside, turn],
  )
  const now = useRef({ list, wish })
  useLayoutEffect(() => {
    now.current = { list, wish }
  })
  // The cards get these, so they stay the same.
  const show = useCallback((id: string) => {
    const s = now.current.list.find((s) => s.id === id)
    if (!s) return
    away.delete(s.asks.id)
    want({ id })
    again()
  }, [])
  const next = useCallback(
    (after?: string) => {
      const { list, wish } = now.current
      const at = list.findIndex((s) => s.id === (after ?? wish?.id))
      if (list.length) show(list[(at + 1) % list.length].id)
    },
    [show],
  )
  const hide = useCallback(() => {
    for (const s of now.current.list) away.add(s.asks.id)
    want(undefined)
    again()
  }, [])
  const done = useCallback((ask: string) => {
    dropDraft(ask)
    sent.add(ask)
    want(undefined)
    again()
    setTimeout(() => {
      sent.delete(ask)
      again()
    }, patience)
  }, [])
  // What is not asked any more needs no memory.
  useEffect(() => {
    if (!away.size || !all) return
    const now = new Set(all.map((s) => s.asks?.id))
    for (const id of away) if (!now.has(id)) away.delete(id)
  }, [all])
  return useMemo(
    () => ({ sessions, list, open, wish, show, next, hide, done }),
    [sessions, list, open, wish, show, next, hide, done],
  )
}

/** A card that only looks in over the edge has no room for a question. */
const enough = 30

/**
 * The one whose question is open at its node, never more than one. It is the one that the user wants
 * to see, or else the first one on the part of the map that they look at.
 */
export function useShown(board: CanvasBoard, { open, wish }: Asking): Asker | undefined {
  const wished = open.find((s) => s.id === wish?.id)
  const [seen, see] = useState<string>()
  const ids = wished ? '' : open.map((s) => s.id).join('\n')
  useLayoutEffect(() => {
    const sheet = document.querySelector<HTMLElement>('.canvasSheet.rnBoard')
    if (!ids || !sheet) return
    const room = sheet.closest('.mapRoom')!
    return watchMap(board, sheet, () => {
      if (!isStill(sheet) || room.querySelector('.rnAskPop:is(:hover, :focus-within)')) return
      const area = room.getBoundingClientRect()
      const inView = ids.split('\n').filter((id) => {
        const r = sheet.querySelector(`[data-port="${CSS.escape(id)}"]`)?.getBoundingClientRect()
        const [x, y] = r
          ? [
              Math.min(r.right, area.right) - Math.max(r.left, area.left),
              Math.min(r.bottom, area.bottom) - Math.max(r.top, area.top),
            ]
          : [0, 0]
        return x > enough && y > enough
      })
      see((old) => (old && inView.includes(old) ? old : inView[0]))
    }).stop
  }, [board, ids])
  return wished ?? open.find((s) => s.id === seen)
}
