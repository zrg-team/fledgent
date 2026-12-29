import { PencilLine } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { onComputer } from '../../lib/agent'
import { Composer } from '../memory/Composer'
import { kindIcons } from '../memory/kinds'
import { isLost } from '../memory/model'
import type { Shared } from './Board'
import { OneMemory } from './OneMemory'
import { Item, Rest, someOf } from './parts'

/** So many are listed in the node at first. */
const most = 5

/** One line to tell all sessions something, what has to be looked at, and what is new. */
export function MemoryRows({ ctx, whole: { memory, waiting }, folds }: Shared) {
  const { t, fmt } = useI18n()
  const { a } = ctx
  const list = [...waiting.lost, ...(memory?.list ?? []).filter((m) => !isLost(m))],
    shown = someOf(list, most, folds, 'memory', (m) => 'memory-' + m.id),
    eager = folds.isOpen('in-tell')
  return (
    <div className="nodeBody whBody">
      <div className="whTell">
        <PencilLine />
        <Composer
          key={String(eager)}
          ctx={ctx}
          of={'overview ' + a.id}
          hint={t('overview.tell')}
          place={a.id}
          here={onComputer(a)}
          eager={eager}
          saved={() => {}}
        />
      </div>
      <div className="nodeLines">
        {shown.map((m) => {
          const Icon = kindIcons[m.kind]
          return (
            <Item
              key={m.id}
              id={'memory-' + m.id}
              folds={folds}
              icon={<Icon />}
              name={m.title}
              title={m.text}
              asks={isLost(m)}
              end={isLost(m) ? t('overview.look') : fmt.moment(m.at)}
            >
              <OneMemory ctx={ctx} m={m} moved={(id) => folds.show(['in-memory-' + id])} />
            </Item>
          )
        })}
      </div>
      <Rest
        id="memory"
        folds={folds}
        more={list.length - shown.length}
        page={t('app.page_memory')}
        go={() => ctx.go('memory')}
      />
    </div>
  )
}
