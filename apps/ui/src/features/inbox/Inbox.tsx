import { ArrowRight, Check, FileText, ListChecks, RefreshCw, ThumbsUp, X } from 'lucide-react'
import { useCallback, useState } from 'react'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { OpenRow } from '../../components/details/OpenRow'
import { Notice } from '../../components/Notice'
import { Origin } from '../../components/Origin'
import { Fact, PageBar } from '../../components/PageBar'
import { ToolButton } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { needsUser, untested } from '../../lib/evaluation'
import { RuleDetails } from '../library/RuleDetails'

/** What the agent would like to learn from the sessions. Each line can be approved right there. */
export function Inbox({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a, go, send } = ctx,
    fresh = a.grow?.documents ? 0 : untested(a).length,
    scanning = ctx.reading === 'scan'
  const [picked, pick] = useState(''),
    n = a.pending.find((x) => x.id === picked)
  const close = useCallback(() => pick(''), [])
  const review = (key: string, action: 'adopt' | 'dismiss') => () =>
    void send({ op: 'review', key, action })
  return (
    <>
      <PageBar
        facts={
          <>
            <Fact>{t('common.profileVersion', { rev: a.rev })}</Fact>
            <Fact>{t('map.proposals', { count: a.pending.length })}</Fact>
          </>
        }
      >
        <ToolButton
          icon={RefreshCw}
          name={t('common.rescan')}
          busy={scanning}
          disabled={ctx.working || scanning}
          onClick={() => void send({ op: 'scan', source: a.settings.source })}
        />
      </PageBar>
      <div className="learned">
        {needsUser(a) && (
          <Notice>
            {t('inbox.draftOpen')}{' '}
            <button className="link" onClick={() => go('studio')}>
              {t('common.viewDraft')}
            </button>
          </Notice>
        )}
        {fresh > 0 && (
          <Notice>
            {t('review.toTest', { count: fresh })}{' '}
            <button className="link" onClick={() => go('documents')}>
              {t('documents.manage')}
            </button>
          </Notice>
        )}
        {a.pending.length ? (
          <ul className="rowList">
            {a.pending.map((x) => (
              <OpenRow
                key={x.id}
                icon={x.source === 'resource' ? FileText : ListChecks}
                name={x.text}
                about={<Origin n={x} />}
                chosen={x === n}
                open={() => pick(x.id)}
              >
                <button
                  className="iconBtn small"
                  data-tip={t('common.dismiss')}
                  aria-label={t('common.dismiss') + ' · ' + x.text}
                  onClick={review(x.id, 'dismiss')}
                >
                  <X />
                </button>
                <button
                  className="btn small"
                  aria-label={t('inbox.approve') + ' · ' + x.text}
                  onClick={review(x.id, 'adopt')}
                >
                  <Check />
                  {t('map.approve')}
                </button>
              </OpenRow>
            ))}
          </ul>
        ) : (
          <div className="blank">
            <ThumbsUp />
            <h2>{t('inbox.emptyTitle')}</h2>
            <p>{t('inbox.emptyBody')}</p>
            <button className="btn" onClick={() => go('library')}>
              {t('inbox.viewLearned')} <ArrowRight />
            </button>
          </div>
        )}
      </div>
      {n && (
        <DetailsPanel of={n.id} close={close}>
          <RuleDetails ctx={ctx} n={n} />
        </DetailsPanel>
      )}
    </>
  )
}
