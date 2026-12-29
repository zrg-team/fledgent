import type { TerminalSize } from '@fledgent/contracts'
import { useLayoutEffect, useState } from 'react'
import { clientCell, gridFor } from '../../lib/screen'

/** What is around the text when only one session is shown, see terminals.css. */
const list = 296
const header = 54
const edge = 18
/** The head of the page that has all sessions, see shell.css. */
const head = 56
/** A page that is not wider than this has the list in a popover, see Terminals.tsx. */
export const wide = 930

/**
 * The size of the terminal that a new session gets. Its client then draws the first page only
 * once. When no terminal is open to measure, the result is close enough.
 */
export function roomFor(): TerminalSize | undefined {
  const open = document.querySelector<HTMLElement>('.tmSplit .terminalBox > div')
  if (open) return gridFor(open, open.clientWidth, open.clientHeight)
  const stage = document.querySelector<HTMLElement>('.stage')
  if (!stage) return
  const beside = stage.clientWidth > wide ? list : 0,
    // The name and the tabs of a project stay above its sessions.
    rows = [...stage.querySelectorAll<HTMLElement>('.agentHead, .agentTabs')],
    above = rows.reduce((sum, row) => sum + row.offsetHeight, 0) || head
  return gridFor(stage, stage.clientWidth - beside - edge, stage.clientHeight - above - header - edge)
}

/** A change of zoom or monitor can change the grid even if the font stays the same. */
export function useCell() {
  const measure = () => clientCell(document.documentElement)
  const [cell, setCell] = useState(measure)
  useLayoutEffect(() => {
    const scale = matchMedia(`(resolution: ${devicePixelRatio}dppx)`)
    const changed = () => setCell(measure())
    scale.addEventListener('change', changed)
    return () => scale.removeEventListener('change', changed)
  }, [cell])
  const { width, height, fontSize, spacing } = cell
  return {
    width,
    height,
    style: { fontSize, letterSpacing: spacing, '--tk-cell': width + 'px', '--tk-line': height + 'px' },
  }
}
