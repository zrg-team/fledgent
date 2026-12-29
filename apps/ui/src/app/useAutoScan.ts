import type { Request, Snapshot, View } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import { demo } from '../services/api'

/** What the app reads by itself: the sessions of the agent, what they used, and which skills. */
export type Reading = 'scan' | 'costScan' | 'checkSkills'

const minute = 60000
/** Opening an agent reads its sessions again, unless that has only just happened. */
const justRead = minute / 2
/**
 * How old each may get while the agent stays open and nothing seems to happen. Events tell
 * earlier that there is news. Counting uses reads every folder.
 */
const oldest = { scan: 60 * minute, costScan: 60 * minute, checkSkills: 60 * minute }
/** These cover every agent at once. */
const shared = (op: Reading) => op !== 'scan'
const keyOf = (op: Reading, id: string) => (shared(op) ? op : op + id)
/** Several events in a row lead to one reading. */
const apart = 2 * minute
const lookAgain = minute / 2

/** What is missing or too old. After a failure it waits as long as after a success. */
function due(a: View, opened: number, news: number, tried: Map<string, number>): Reading | undefined {
  const now = Date.now()
  const old = (op: Reading, at: number, limit: number) =>
    at < limit && (tried.get(keyOf(op, a.id)) ?? 0) < limit
  // The background process does not always count the examples.
  const read = a.scan.examples === undefined ? 0 : a.scan.at
  const newest = (op: 'scan' | 'costScan') =>
    Math.max(opened - justRead, now - oldest[op], Math.min(news, now - apart))
  if (!a.folderGone && old('scan', read, newest('scan'))) return 'scan'
  if (old('costScan', a.report?.at ?? 0, newest('costScan'))) return 'costScan'
  const { kit } = a,
    count = !!kit?.skills.length && old('checkSkills', kit.at, now - oldest.checkSkills)
  return count ? 'checkSkills' : undefined
}

/**
 * Keeps the figures of an open agent up to date, so nobody has to press a button to see them.
 * It runs beside everything else: no button waits for it. It calls no model. Behind other windows it
 * goes on, so a project also learns while somebody works elsewhere.
 */
export function useAutoScan({
  a,
  busy,
  ask,
  update,
  fail,
}: {
  /** The agent that is open, or nothing on the pages of the main menu. */
  a?: View
  /** The user has started a long request. This waits for its end. */
  busy: boolean
  ask: (r: Request) => Promise<Snapshot>
  update: (data: Snapshot) => void
  fail: (problem: Text) => void
}): { reading?: Reading; readAgain: () => void } {
  const [now, set] = useState<{ op: Reading; id: string }>()
  const [tick, beat] = useState(0)
  const tried = useRef(new Map<string, number>()),
    opened = useRef({ id: '', at: 0, news: 0 }),
    id = a?.id ?? ''
  if (opened.current.id !== id) opened.current = { id, at: Date.now(), news: 0 }

  useEffect(() => {
    if (!id || demo) return
    const look = () => {
      if (!document.hidden) beat((x) => x + 1)
    }
    const timer = window.setInterval(look, lookAgain)
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [id])

  async function read(agent: View, op: Reading) {
    const { id, version, settings } = agent
    tried.current.set(keyOf(op, id), Date.now())
    set({ op, id })
    const requests: Record<Reading, Request> = {
      scan: { op: 'scan', id, version, source: settings.source, auto: true },
      // Local logs only. The limits of a plan come from its provider, so only the Cost page asks.
      costScan: { op: 'costScan', all: true, auto: true },
      checkSkills: { op: 'checkSkills', id, version },
    }
    try {
      update(await ask(requests[op]))
    } catch (e) {
      // Older figures stay on the screen with their time. Without any, the user needs the reason.
      if (op === 'scan' && !agent.scan.at && opened.current.id === id) fail(toText(e))
    } finally {
      set(undefined)
    }
  }
  const { at, news } = opened.current
  const next = demo || !a || busy || now ? undefined : due(a, at, news, tried.current)
  useEffect(() => {
    if (a && next && !document.hidden) void read(a, next)
  }, [id, next, tick])

  /** Something has happened in the sessions of the open agent. */
  const readAgain = useCallback(() => {
    opened.current.news = Date.now()
    beat((x) => x + 1)
  }, [])
  const shown = now && (now.id === id || shared(now.op))
  return { reading: shown ? now.op : undefined, readAgain }
}
