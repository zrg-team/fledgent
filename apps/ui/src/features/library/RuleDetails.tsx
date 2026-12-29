import type { Note } from '@fledgent/contracts'
import { ArrowRight, Check, FileCode2, ListChecks, MessagesSquare, Trash2, X } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { More } from '../../components/More'
import { Notice } from '../../components/Notice'
import { Origin } from '../../components/Origin'
import { RuleText } from '../../components/RuleText'
import { SourceIds } from '../../components/SourceIds'
import { useI18n } from '../../i18n/I18nProvider'
import { installed } from '../../lib/agent'
import { names } from '../../lib/clients'
import { AutoTag } from '../grow/AutoTag'

/** One convention, in use or only proposed: where it is from, what it changes, and what to do with it. */
export function RuleDetails({ ctx, n, children }: { ctx: Ctx; n: Note; children?: ReactNode }) {
  const { t } = useI18n()
  const { a, send } = ctx,
    active = a.policy.rules.some((r) => r.id === n.id),
    ready = installed(a),
    rival = !active && a.policy.rules.find((r) => r.id === a.against?.[n.id])
  const review = (action: 'adopt' | 'dismiss' | 'revoke') => () =>
    void send({ op: 'review', action, key: n.id })
  return (
    <>
      <DetailsTitle
        kind={t(active ? 'map.inProfile' : 'map.notApplied')}
        mark={
          <span className="tile">
            <ListChecks />
          </span>
        }
      >
        {n.text} <AutoTag of={n} />
      </DetailsTitle>
      <div className="detailsActs">
        {active ? (
          <button className="btn" onClick={review('revoke')}>
            <Trash2 />
            {t('library.removeRule')}
          </button>
        ) : (
          <>
            <button className="btn primary" onClick={review('adopt')}>
              <Check />
              {t(rival ? 'overview.publishInstead' : 'overview.publish')}
            </button>
            <button className="btn" onClick={review('dismiss')}>
              <X />
              {t('common.dismiss')}
            </button>
          </>
        )}
      </div>
      {!active && <small>{t('inbox.dismissHint')}</small>}
      {rival && (
        <Notice>
          <RuleText text={t('overview.oppositeWhy', { rule: rival.text })} />
        </Notice>
      )}
      <div className="miniFlow">
        <span>
          <MessagesSquare />
          {n.sessions.length
            ? t('common.sessions', { count: n.sessions.length })
            : n.resource || t(`common.origin_${n.source}`)}
        </span>
        <ArrowRight />
        <span>
          <ListChecks />
          {t('map.convention')}
        </span>
        <ArrowRight />
        <span>
          <FileCode2 />v{a.rev + (active ? 0 : 1)}
        </span>
      </div>
      <section>
        <h3>{t('inbox.proposalSource')}</h3>
        <Origin n={n} />
        {n.sessions.length > 0 && (
          <More title={t('inbox.sessionIds')}>
            <SourceIds ids={n.sessions} />
          </More>
        )}
      </section>
      {active ? (
        <small>{t('inbox.guidanceOnly')}</small>
      ) : (
        <section>
          <h3>{t('inbox.nextSession')}</h3>
          <p>
            {ready.length
              ? t('inbox.nextInstalled', { clients: ready.map((c) => names[c]).join(', ') })
              : t('inbox.nextMissing')}
          </p>
          <small>{t('inbox.guidanceOnly')}</small>
        </section>
      )}
      {children}
    </>
  )
}
