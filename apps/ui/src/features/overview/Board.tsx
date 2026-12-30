import type { Guides, SyncLook } from '@fledgent/contracts'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import type { CanvasBoard, Link } from '../../components/canvas/board'
import { Canvas } from '../../components/canvas/Canvas'
import { usePorts, type Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import type { Tests } from '../grown/useTests'
import type { Apart } from '../memory/apart'
import type { Drift } from '../sync/model'
import type { Folds } from './folds'
import { Grown } from './Grown'
import { Hub } from './Hub'
import type { Reveal } from './model'
import { Sources } from './Sources'
import { Supplies } from './Supplies'
import type { ByItself } from './useAlone'
import type { Whole } from './useWhole'
import { Work } from './Work'

/** What every node of the map works with. */
export type Shared = {
  ctx: Ctx
  whole: Whole
  /** What the project does without a question. */
  alone: ByItself
  /** The memories that not every client of the project knows, while they do not share them. */
  apart?: Apart
  /** What not every client of the project is told. */
  drift: Drift
  /** Which nodes are open. */
  folds: Folds
  port: Port
  /** Opens something elsewhere on the map and brings it into view. */
  reveal: Reveal
  tests: Tests
  /** Opens the dialog that tests skills which the project has already. */
  test: (ids: string[]) => void
}

/**
 * The whole project at one look, read from left to right: what it learns from, what it has learned and
 * what it was given, the project itself, and who works with all that.
 */
export function Board({
  board,
  guides,
  look,
  seen,
  dock,
  ...given
}: Omit<Shared, 'port'> & {
  board: CanvasBoard
  guides?: Guides
  look?: SyncLook
  /** The node that has just been brought into view. */
  seen: string
  dock: ReactNode
}) {
  const { t } = useI18n()
  const { ctx, whole, folds, apart, drift } = given
  const { a } = ctx
  const { runs, branches, memory, tidy, results, skills } = whole
  const port = usePorts(
    board,
    seen,
    ...[a, folds.state, guides, look, runs, branches, memory, tidy, results, skills, ctx.firstRead],
    ...[!apart, !drift.instructions, !drift.skills],
  )
  /** Whether something new may come in from there right now. A test only shows on its own wire. */
  const looks = ctx.doing === 'scan' || ctx.doing === 'quickLearn' || ctx.reading === 'scan',
    reads = ctx.doing === 'readDocuments',
    tested = skills.filter((x) => x.state === 'testing').map((x) => 'skill-' + x.key)
  /** Light only runs while something is being read. A quiet map stands still. */
  const moves = ({ source, target }: Link) =>
    (looks && source.startsWith('sessions')) ||
    (/^(documents|file-)/.test(source) && (reads || tested.includes(target))) ||
    (source.startsWith('sessions') && tested.includes(target))
  const shared = { ...given, port },
    closed = folds.mode === false
  return (
    <Canvas
      board={board}
      label={t('map.region')}
      name="board wholeBoard"
      flow={(link) => (moves(link) ? 'on' : undefined)}
      dock={dock}
    >
      <Column board={board} closed={closed}>
        <Sources {...shared} />
      </Column>
      <Column board={board} closed={closed}>
        <Grown {...shared} />
        <Supplies {...shared} guides={guides} />
      </Column>
      <Column board={board} closed={closed}>
        <Hub {...shared} />
      </Column>
      <Column board={board} closed={closed} name="whWork">
        <Work {...shared} guides={guides} look={look} />
      </Column>
    </Canvas>
  )
}

/**
 * Nodes below each other, in the middle of the first screen. What opens makes the column longer at its
 * lower end, so the row that somebody has clicked stays where it is, as long as there is room below.
 */
function Column({
  board,
  closed,
  name = '',
  children,
}: {
  board: CanvasBoard
  closed: boolean
  name?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  /** The board knows when it can have another height. After each render it would be asked too often. */
  useLayoutEffect(
    () =>
      board.before(() => {
        const el = ref.current!,
          { style } = el.parentElement!
        const now = el.offsetHeight + 'px'
        if (closed || !style.getPropertyValue('--closed'))
          if (style.getPropertyValue('--closed') !== now) style.setProperty('--closed', now)
      }),
    [board, closed],
  )
  return (
    <div className="whColumn">
      {/* As high as its nodes, because the map takes its turns from where this one begins and ends. */}
      <div className={'whStack ' + name} ref={ref}>
        {children}
      </div>
    </div>
  )
}
