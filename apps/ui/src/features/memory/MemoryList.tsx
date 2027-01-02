import type { View } from '@fledgent/contracts'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import type { GraphBoard } from '../../components/graph/board'
import { useRows } from '../../lib/useRows'
import { MemoryRow, type Shown } from './MemoryRow'
import type { Used } from './use/model'

/** The height of a row, and of the name of a part that stays above them, see memory.css. */
const high = 56,
  lid = 34

export type Part = { id: string; name: string; count: string; list: Shown[] }

/** All memories of a page in parts, each below its name. Only the rows that can be seen are drawn. */
export function MemoryList({
  projects,
  parts,
  nameOf,
  chosen,
  added,
  board,
  colors,
  mixed,
  better,
  used,
  open,
  aside,
  children,
}: {
  projects: View[]
  parts: Part[]
  /** The name of the project of each one. Missing where all are from the same. */
  nameOf?: (place: string) => string
  chosen?: string
  added?: string
  /** The map beside it. The row and the dot of a memory light up together. */
  board: GraphBoard
  /** The colors of their dots there. */
  colors?: ReadonlyMap<string, string>
  /** Not all agents know the same, so each row says who does. */
  mixed: boolean
  /** When Fledgent has improved some of them lately. */
  better?: ReadonlyMap<string, number>
  /** Each row says how often it was opened. Missing where the list is about something else. */
  used?: Used
  open: (id: string) => void
  /** Beside the name of the first part. */
  aside?: ReactNode
  /** What comes after the last row. */
  children?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null),
    top = useRef(true)
  const first = parts[0]?.list[0]?.id
  // A row that comes first pushes the others down. Whoever is at the top sees it.
  useLayoutEffect(() => {
    if (top.current) box.current!.scrollTop = 0
  }, [first])
  useLayoutEffect(() => {
    if (added && first === added) box.current!.scrollTop = 0
  }, [added, first])
  useEffect(() => {
    let lit: Element | null = null
    const look = () => {
      const row = board.pointed && box.current!.querySelector(`[data-id="${CSS.escape(board.pointed)}"]`)
      if (row === lit) return
      lit?.removeAttribute('data-lit')
      lit = row || null
      lit?.setAttribute('data-lit', '')
    }
    return board.follow(look)
  }, [board])

  function key(e: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key],
      row = document.activeElement?.closest('.memRow')
    if (!step || !row || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    const all = [...box.current!.querySelectorAll<HTMLElement>('.memRow')],
      next = all[all.indexOf(row as HTMLElement) + step]
    if (!next) return
    next.focus()
    next.scrollIntoView({ block: 'nearest' })
  }
  // While a memory is open, the list is out of sight. The keyboard comes back to where it was.
  const last = useRef(chosen)
  useEffect(() => {
    const row =
      !chosen &&
      last.current &&
      document.activeElement === document.body &&
      box.current!.querySelector<HTMLElement>(`[data-id="${CSS.escape(last.current)}"]`)
    if (row) row.focus({ preventScroll: true })
    last.current = chosen
  }, [chosen])
  const idOf = (target: EventTarget) => (target as Element).closest<HTMLElement>('.memRow')?.dataset.id
  return (
    <div
      className="memList"
      ref={box}
      onScroll={(e) => (top.current = e.currentTarget.scrollTop < 4)}
      onKeyDown={key}
      onPointerOver={(e) => board.light(idOf(e.target) ?? '')}
      onPointerLeave={() => board.light('')}
    >
      {parts.map((part, n) => (
        <Rows
          key={part.id}
          part={part}
          aside={!n && aside}
          {...{ projects, nameOf, chosen, added, colors, mixed, better, used, open }}
        />
      ))}
      {children}
    </div>
  )
}

function Rows({
  projects,
  part: { name, count, list },
  aside,
  nameOf,
  chosen,
  added,
  colors,
  mixed,
  better,
  used,
  open,
}: {
  projects: View[]
  part: Part
  aside?: ReactNode
  nameOf?: (place: string) => string
  chosen?: string
  added?: string
  colors?: ReadonlyMap<string, string>
  mixed: boolean
  better?: ReadonlyMap<string, number>
  /** Each row says how often it was opened. Missing where the list is about something else. */
  used?: Used
  open: (id: string) => void
}) {
  const keys = useMemo(() => list.map((m) => m.id), [list])
  const rows = useRows(keys, () => high)
  rows.lid = lid
  const attach = useCallback((el: HTMLDivElement | null) => {
    rows.setList(el)
    rows.setBox(el?.closest<HTMLElement>('.memList') ?? null)
  }, [])
  // What was opened on the map, or with a link, may be far away in the list.
  useLayoutEffect(() => {
    if (chosen && keys.includes(chosen)) rows.show(chosen, 'near')
  }, [chosen])
  return (
    <section aria-label={name}>
      <div className="memPart">
        <h2>
          {name} <small>{count}</small>
        </h2>
        {aside}
      </div>
      <div ref={attach}>
        <div />
        {list.slice(rows.from, rows.to).map((m) => (
          <MemoryRow
            key={m.id}
            memory={m}
            project={m.member ? projects.find((a) => a.id === m.place) : undefined}
            place={nameOf?.(m.place)}
            color={colors?.get(m.id)}
            who={mixed}
            chosen={m.id === chosen}
            added={m.id === added}
            better={better?.get(m.id)}
            times={used && (used.of.get(m.id)?.reads ?? 0)}
            open={open}
          />
        ))}
        <div />
      </div>
    </section>
  )
}
