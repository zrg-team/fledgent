import { ChevronDown, FileText, PencilLine, RotateCcw, Sparkles } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { clientsHere } from '../../lib/here'
import { Composer } from '../memory/Composer'
import { kindIcons } from '../memory/kinds'
import { isLost } from '../memory/model'
import { doneIn, tidyIcons, tokensTo } from '../memory/tidy/model'
import { wantTidy } from '../memory/tidy/useTidy'
import type { Shared } from './Board'
import { OneMemory } from './OneMemory'
import { Item, Quick, Rest, Scroll, someOf } from './parts'

/** So many are listed in the node at first. */
const most = 5
/** The page has the older ones. */
const lately = 30

/** One line to tell all sessions something, what has to be looked at, and what is new. */
export function MemoryRows(shared: Shared) {
  const { ctx, whole, folds } = shared,
    { memory, waiting } = whole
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
          here={clientsHere(a)}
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
      <Improved {...shared} />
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

/** What has got better by itself, and the old version of each with one click. */
function Improved({ ctx, whole: { tidy }, folds }: Shared) {
  const { t, fmt } = useI18n()
  const list = doneIn(tidy?.places ?? []).filter((d) => d.auto),
    isOpen = folds.isOpen('in-improved')
  if (!list.length) return null
  return (
    <div className="nodeLines">
      <button
        type="button"
        className="nodeLine"
        aria-expanded={isOpen}
        onClick={() => folds.toggle('in-improved')}
      >
        <Sparkles />
        <span>{t('overview.improved', { count: list.length })}</span>
        <ChevronDown className="whSign" />
      </button>
      {isOpen && (
        <Scroll>
          {list.slice(0, lately).map((d) => {
            const Icon = tidyIcons[d.kind]
            return (
              <div key={d.token} className="nodeLine isFact" title={d.summary || d.title}>
                <Icon />
                <span>
                  <span className="cut">{d.title}</span>
                  <small className="cut">
                    {[d.guess && t('tidy.guess'), d.summary || fmt.moment(d.at)]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <Quick
                  icon={RotateCcw}
                  plain
                  name={t('tidy.restore')}
                  disabled={ctx.working}
                  act={() =>
                    ctx
                      .remember({ op: 'memoryRestore', token: tokensTo(d, list) })
                      .catch((e) => (ctx.fail(e), false))
                  }
                />
              </div>
            )
          })}
        </Scroll>
      )}
      {isOpen && (
        <div className="whActs">
          <Quick
            icon={FileText}
            name={t('tidy.showDone')}
            act={() => {
              ctx.go('memory')
              wantTidy()
            }}
          />
        </div>
      )}
    </div>
  )
}
