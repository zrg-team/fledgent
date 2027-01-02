import { clients, type Client, type View } from '@fledgent/contracts'
import { History } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { CanvasTools } from '../../components/canvas/CanvasTools'
import type { GraphBoard } from '../../components/graph/board'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names, ownText } from '../../lib/clients'
import { useNarrow } from '../../lib/useNarrow'
import { MemoryGraph, type By, type Group, type MemoryPicture } from './MemoryGraph'
import type { Used } from './use/model'
import { ReplayBar } from './use/ReplayBar'

/** With less room than this, the legend and the tools stand above the field and not beside it. */
const roomy = 800

/** The graph of the memories, and what floats on it: who wrote them, a field and its tools. */
export function MemoryStage({
  board,
  drawn,
  blank,
  project,
  matches,
  busy,
  used,
  waits,
  chosen,
  open,
  pick,
  by,
  under,
  top,
  count,
  keepers,
  shares,
  keeper,
  openKeeper,
  children,
}: {
  board: GraphBoard
  /** Missing while there is nothing to show, and where the list has the room for itself. */
  drawn?: MemoryPicture
  /** Stands there instead. */
  blank?: ReactNode
  /** The project whose memories these are. */
  project?: View
  matches?: (id: string) => boolean
  /** A client compares the memories. A light goes over them. */
  busy: boolean
  /** How sessions use the memories. */
  used?: Used
  /** The map comes as soon as enough is known about that. */
  waits?: boolean
  chosen?: string
  open: (id: string) => void
  pick: (group: Group) => void
  by: By
  /** It goes up to the edge of the page, and the row above it lies on it. */
  under: boolean
  /** What stands at its top where that row has a place of its own. */
  top?: ReactNode
  /** How many of the memories each agent has written. */
  count: Record<Client, number>
  /** Those that are on this computer or have left something here. */
  keepers: readonly Client[]
  /** All of them write to one memory. */
  shares: boolean
  /** The agent whose way to remember is open. */
  keeper?: Client
  openKeeper: (client: Client) => void
  /** The field for something new. */
  children: ReactNode
}) {
  const { t, fmt } = useI18n()
  const box = useRef<HTMLDivElement>(null),
    tight = useNarrow(box, roomy)
  const [replays, setReplays] = useState(false),
    leave = useCallback(() => setReplays(false), []),
    told = !!drawn && !!used?.moments.length
  // Another page or an empty one has nothing to show.
  useEffect(() => {
    if (!told) setReplays(false)
  }, [told])
  return (
    <div
      className={under ? 'memStage underBar' : 'memStage'}
      ref={box}
      data-tight={tight || undefined}
      data-bare={(!drawn && !blank) || undefined}
      data-busy={(!!drawn && busy) || undefined}
    >
      {drawn ? (
        <MemoryGraph
          board={board}
          drawn={drawn}
          room={tight ? 'tight' : 'roomy'}
          project={project}
          matches={matches}
          chosen={chosen}
          used={used}
          open={open}
          pick={pick}
        />
      ) : (
        blank
      )}
      {drawn && top && <div className="memTop">{top}</div>}
      {(drawn || waits) && used && used.reading !== null && (
        <div className="memReading" role="status">
          {t('memoryUse.reading')}
          <span className="memFill">
            <i style={{ width: `${used.reading}%` }} />
          </span>
        </div>
      )}
      <div className="memFoot" data-replays={(replays && told) || undefined}>
        {drawn && (
          <div
            className="memLegend"
            role="group"
            aria-label={t('memory.keepers')}
            // The colors on the graph are theirs only when it is grouped by them.
            data-colors={by === 'client' || undefined}
          >
            {keepers.map((c) => (
              <button
                key={c}
                data-client={c}
                data-tip={
                  shares ? t('memory.keeperShares') : (ownText(t, c, 'remembers') ?? t('memory.keeper'))
                }
                aria-label={`${names[c]} · ${fmt.number(count[c])}`}
                aria-current={c === keeper || undefined}
                onClick={() => openKeeper(c)}
              >
                <Logo index={clients.indexOf(c)} />
                <span>{names[c]}</span>
                <b>{fmt.number(count[c])}</b>
              </button>
            ))}
          </div>
        )}
        {children}
        {replays && told && <ReplayBar key={project?.id} board={board} used={used!} close={leave} />}
        {drawn && (
          <div className="memTools">
            {told && !replays && (
              <button
                className="memReplay"
                data-tip={t('memoryUse.replayTip')}
                onClick={() => setReplays(true)}
              >
                <History />
                {t('memoryUse.replay')}
              </button>
            )}
            <CanvasTools board={board} />
          </div>
        )}
      </div>
    </div>
  )
}
