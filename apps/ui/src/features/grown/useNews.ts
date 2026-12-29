import { useEffect, useRef, useState } from 'react'
import type { Link } from '../../components/canvas/board'
import type { WayState } from './ways'

/** As long as a light needs for a wire, see canvas.css, and once more. */
const shining = 2900

/** What has just come or was added, for as long as a light runs along its wire. */
export function useNews(ways: { key: string; state: WayState }[]) {
  const last = useRef<Map<string, WayState>>(undefined),
    [news, tell] = useState<ReadonlyMap<string, 'draft' | 'added'>>(new Map())
  const now = ways.map((w) => w.key + ' ' + w.state).join('\n')
  useEffect(() => {
    const old = last.current
    last.current = new Map(ways.map((w) => [w.key, w.state]))
    // The first picture has no news.
    if (!old) return
    const came = ways.flatMap((w): [string, 'draft' | 'added'][] => {
      if (!old.has(w.key)) return [[w.key, w.state === 'added' ? 'added' : 'draft']]
      return w.state === 'added' && old.get(w.key) !== 'added' ? [[w.key, 'added']] : []
    })
    if (!came.length) return
    tell((all) => new Map([...all, ...came]))
    window.setTimeout(
      () => tell((all) => new Map([...all].filter(([key]) => !came.some(([k]) => k === key)))),
      shining,
    )
  }, [now])
  /** A draft comes from its source, and an added skill goes on to the project. */
  const moves = ({ source, target }: Link) =>
    [...news].some(([key, what]) => (what === 'added' ? source : target) === 'skill-' + key)
  return { news, moves, added: [...news.values()].includes('added') }
}
