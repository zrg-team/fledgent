import { Brain, ChevronDown, Files, GraduationCap, MessagesSquare } from 'lucide-react'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { AgentAvatar } from '../agents/AgentAvatars'
import type { Shared } from './Board'
import { to } from './shown'
import { connected, hurdle, newOf, span } from './model'
import { Rest } from './parts'
import { Growth } from './pictures'
import type { ByItself } from './useAlone'

const kinds = { skill: GraduationCap, memory: Brain }
/** So many of the last things that it has learned are named. */
const latest = 6

/**
 * The project in the middle: what it knows by now, how that has grown, and everything that it can do
 * by itself to know more.
 */
export function Hub({ ctx, alone, whole: { lessons, memory, unread }, folds, port, reveal }: Shared) {
  const { t, fmt } = useI18n()
  const { a } = ctx
  const fresh = newOf(lessons),
    isOpen = folds.isOpen('agent')
  const out = connected(a).map((c) => to('dest-' + c, !hurdle(a, c)))
  return (
    <div className="node hub whHub" data-move="agent" {...port('agent', out.join(' ') || 'clients~')}>
      <button
        className="whCore"
        data-anchor
        aria-label={a.name + ' · ' + t('overview.howGrown')}
        aria-expanded={isOpen}
        onClick={() => folds.toggle('agent')}
      >
        <AgentAvatar id={a.id} />
        <b>{a.name}</b>
        {(memory || unread) && (
          <>
            <strong key={lessons.length}>{fmt.number(lessons.length)}</strong>
            <small>{t('overview.learned', { count: lessons.length })}</small>
          </>
        )}
        {fresh > 0 && <small className="whFresh">{t('overview.week', { count: fresh })}</small>}
        <ChevronDown className="whSign" />
        <Growth list={lessons} days={span} />
      </button>
      {isOpen && (
        <div className="nodeBody whBody whLatest">
          <small>{t(lessons.length ? 'overview.latest' : 'way.noneYet')}</small>
          <div className="nodeLines">
            {lessons.slice(0, latest).map((x) => {
              const Icon = kinds[x.kind]
              return (
                <button
                  key={x.key}
                  className="nodeLine"
                  title={x.name}
                  onClick={() => reveal(...x.place)}
                >
                  <Icon aria-label={t(`overview.kind_${x.kind}`)} />
                  <span>
                    <span className="cut">{x.name}</span>
                    <small className="cut">
                      {[x.at > 0 && fmt.moment(x.at), x.from && t('way.from', { source: x.from })]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                </button>
              )
            })}
          </div>
          <Rest id="agent" folds={folds} page={t('app.page_log')} go={() => ctx.go('log')} />
        </div>
      )}
      <Switches {...alone} />
    </div>
  )
}

const options = [
  { id: 'sessions', icon: MessagesSquare },
  { id: 'documents', icon: Files },
  { id: 'memories', icon: Brain },
] as const
/** What the project does without a question. Each has a switch of its own, and all are in view. */
function Switches({ on: now, choose }: ByItself) {
  const { t } = useI18n()
  return (
    <div className="whAuto" role="group" aria-label={t('overview.byItself')}>
      <small>{t('overview.byItself')}</small>
      {options.map(({ id, icon: Icon }) => {
        const on = now[id]
        return (
          <label key={id} data-on={on || undefined}>
            <Icon />
            <span>
              {t(`overview.auto_${id}`)}
              <small>{t(`overview.${on ? 'on' : 'off'}_${id}`)}</small>
            </span>
            <Toggle label={t(`overview.auto_${id}`)} on={on} flip={() => choose(id, !on)} />
          </label>
        )
      })}
    </div>
  )
}
