import type { Check } from '@fledgent/contracts'
import { Pin, SquareTerminal, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Facts } from '../../components/details/Facts'
import { SourceIds } from '../../components/SourceIds'
import { useI18n } from '../../i18n/I18nProvider'
import { stateOf } from './commands'

/** A command that the agent is told to check its work with, and how it went in the sessions. */
export function CommandDetails({ ctx, c, children }: { ctx: Ctx; c: Check; children?: ReactNode }) {
  const { t, fmt } = useI18n()
  const { a, send } = ctx,
    state = stateOf(a, c)
  return (
    <>
      <DetailsTitle
        kind={t(`library.${state}`)}
        mark={
          <span className="tile">
            <SquareTerminal />
          </span>
        }
      >
        <code className="plainCode">{c.command}</code>
      </DetailsTitle>
      <div className="detailsActs">
        {state !== 'pinned' && !!c.passes && !c.fails && (
          <button
            className="btn"
            data-tip={t('library.pinHint')}
            onClick={() => send({ op: 'review', action: 'approve', key: c.id })}
          >
            <Pin />
            {t('library.pin')}
          </button>
        )}
        {state !== 'outside' && (
          <button className="btn" onClick={() => send({ op: 'review', action: 'revoke', key: c.id })}>
            <Trash2 />
            {t('common.remove')}
          </button>
        )}
      </div>
      <Facts
        rows={[
          [t('library.passed'), fmt.number(c.passes)],
          [t('library.failed'), fmt.number(c.fails)],
        ]}
      />
      <section>
        <h3>{t('map.savedSessions')}</h3>
        {c.sessions.length ? <SourceIds ids={c.sessions} /> : <small>{t('map.noSessionIds')}</small>}
      </section>
      {children}
    </>
  )
}
