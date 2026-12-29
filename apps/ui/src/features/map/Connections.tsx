import {
  type Skill,
  type Note,
  type Client,
  type Guides,
  clients,
  usesFreehand,
} from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { Play, Terminal } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import type { CanvasBoard, Link } from '../../components/canvas/board'
import { Canvas } from '../../components/canvas/Canvas'
import { usePorts } from '../../components/canvas/useBoard'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { demo } from '../../services/api'
import { GuideCard } from '../guides/GuideCard'
import { ownGuide } from '../guides/model'
import { commandList } from './graph'
import { GrowCard } from './GrowCard'
import { Hub } from './Hub'
import type { Opened, SectionId } from './sections'
import { Sources } from './Sources'
import { Supplies } from './Supplies'

/** Light runs along the wires of the sources that are being read. */
function movesOf({ doing, reading }: Ctx) {
  const parts =
    doing === 'readDocuments'
      ? ['docs']
      : doing === 'scan' || doing === 'quickLearn' || reading === 'scan'
        ? ['learn', 'commands']
        : []
  return parts.length ? ({ target }: Link) => parts.includes(target) : undefined
}

/**
 * The project in the middle. On its left is what it learns from and what it was given. On its
 * right is what it gives to the clients: Freehand, and the instructions that a session starts with.
 */
export function Connections({
  ctx,
  board,
  chosen,
  expanded,
  opened,
  toggle,
  lineage,
  inspect,
  source,
  documentSource,
  command,
  guides,
  guide,
  clean,
  dock,
}: {
  ctx: Ctx
  board: CanvasBoard
  /** The node whose details are open. */
  chosen: string
  expanded: boolean
  opened: Opened
  toggle: (id: SectionId) => void
  lineage: (s: Skill) => void
  inspect: (n: Note) => void
  source: (c: Client) => void
  documentSource: (key: string) => void
  command: (key: string) => void
  /** The files that the clients read here, once they are known. */
  guides?: Guides
  guide: (key: string) => void
  /** Opens the dialog that takes skills away. */
  clean: (ids: string[]) => void
  dock: ReactNode
}) {
  const { t } = useI18n()
  const { a, go } = ctx
  const ports = usePorts(board, chosen, a, expanded, opened, guides),
    { port } = ports
  const free = demo || a.freehand?.ready,
    off = !usesFreehand(a)
  /** The way to a client. It is only planned while the client cannot start with what comes here. */
  const to = (c: Client, works: boolean | undefined) =>
    'dest-' + c + (works && (demo || a.available?.[c]) ? '' : '~')
  const out = clients.map((c) => to(c, free && !off && a.profiles[c].state === 'ready'))
  const shared = { ctx, expanded, port }
  return (
    <Canvas
      board={board}
      ports={ports}
      label={t('map.region')}
      name="board overBoard"
      moves={movesOf(ctx)}
      dock={dock}
    >
      <div className="boardColumn">
        <Sources
          {...shared}
          opened={opened}
          toggle={toggle}
          source={source}
          documentSource={documentSource}
          lineage={lineage}
        />
      </div>
      <div className="boardColumn">
        <GrowCard
          {...shared}
          commands={commandList(a)}
          opened={opened}
          toggle={toggle}
          lineage={lineage}
          inspect={inspect}
          command={command}
        />
        <Supplies {...shared} opened={opened} toggle={toggle} clean={clean} />
      </div>
      <div className="boardColumn">
        <Hub {...shared} out={(off || !free ? 'free~' : 'free') + ' guide-' + ownGuide} />
      </div>
      <div className="boardColumn">
        <button
          {...port('free', out.join(' '))}
          data-move="free"
          className="node main nodeRow"
          data-off={off}
          onClick={() => go('free')}
        >
          <Terminal />
          <span>
            <b className="cut">Freehand</b>
            <small className="cut">
              {off
                ? t('map.ownTools')
                : free
                  ? 'Bash · ' + t('map.oneTool')
                  : translateText(a.freehand?.issue, t)}
            </small>
          </span>
          {(off || !free) && <em>{t(off ? 'app.auto_off' : 'map.needsSetup')}</em>}
        </button>
        <GuideCard ctx={ctx} guides={guides} expanded={expanded} port={port} to={to} open={guide} />
      </div>
      <div className="boardColumn">
        {clients.map((c, i) => {
          const p = a.profiles[c],
            missing = !demo && !a.available?.[c]
          return (
            <button
              key={c}
              className="node nodeRow"
              {...port('dest-' + c)}
              data-move={'dest-' + c}
              title={t('freehand.runWith', { client: names[c] })}
              onClick={() => ctx.run(ctx.a.id, c)}
            >
              <Logo index={i} />
              <span>
                <b className="cut">{names[c]}</b>
                <small className="cut" data-asks={(!missing && p.state !== 'ready') || undefined}>
                  {missing ? t('common.cliMissing') : t(`map.target_${p.state}`)}
                </small>
                {expanded && <small>{p.path}</small>}
              </span>
              <Play className="nodeAct" />
            </button>
          )
        })}
      </div>
    </Canvas>
  )
}
