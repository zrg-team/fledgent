import { callsPerTest, maxSkills, type Client } from '@fledgent/contracts'
import { Check, FlaskConical, Square } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { TestProgress } from '../../components/TestProgress'
import { useI18n } from '../../i18n/I18nProvider'
import { allNames, names } from '../../lib/clients'
import { running } from '../../lib/evaluation'
import { clientsHere, preferred } from '../../lib/here'
import { open, type Row } from '../../lib/newSkills'
import { oldRoom } from '../../lib/skillRoom'
import { ReviewBar } from '../grow/ReviewCard'
import { SkillWarning } from '../grow/SkillWarning'
import { TestedBy } from '../grow/TestedBy'

/** Starts the tests of the chosen skills with one click, and shows how far they are. */
export function TestBar({
  ctx,
  picked,
  drafts,
  reset,
}: {
  ctx: Ctx
  picked: Row[]
  drafts: Row[]
  reset: () => void
}) {
  const { t, fmt } = useI18n()
  const { a, send } = ctx
  const ready = clientsHere(a)
  const [wanted, choose] = useState<Client>()
  const client = preferred(ready, wanted, a.client)
  const run = running(a, 'documents')
  if (run || a.documents?.queue)
    return (
      <ReviewBar>
        {run ? <TestProgress run={run} /> : <b className="grow">{t('review.starting')}</b>}
        <small>{t('review.running')}</small>
        <button className="btn" onClick={() => send({ op: 'stopTests' })}>
          <Square />
          {t('review.stop')}
        </button>
      </ReviewBar>
    )
  // Those with a result wait for nothing. They can still be chosen for another test.
  if (!picked.length && !drafts.some(open)) return null
  const chosen = picked.map((r) => r.name)
  const free = maxSkills - (a.policy.skills?.length ?? 0),
    fresh = picked.filter((r) => !r.update).length
  const blocked = (free <= 0 && fresh > 0 && fresh === picked.length) || fresh > oldRoom(a)
  async function decide(accept: boolean) {
    if (await send({ op: 'documentDraft', names: chosen, accept })) reset()
  }
  return (
    <ReviewBar>
      {!client && (
        <Notice kind="warn">{t('review.noClient', { clients: fmt.list(allNames, 'or') })}</Notice>
      )}
      <SkillWarning ctx={ctx} adds={fresh} />
      {fresh > free && (
        <Notice kind="warn">
          {free > 0
            ? t('review.places', { count: free, most: maxSkills })
            : t('review.noPlace', { most: maxSkills })}
        </Notice>
      )}
      {client && (
        <>
          <TestedBy ready={ready} client={client} choose={choose} />
          <small className="grow">
            {t('review.cost', { count: picked.length * callsPerTest, client: names[client] })}.{' '}
            {t('review.stopHint')}
          </small>
        </>
      )}
      <div className="reviewActs">
        <button className="btn" disabled={!picked.length} onClick={() => decide(false)}>
          {t('review.dismiss', { count: picked.length })}
        </button>
        {client ? (
          <button
            className="btn primary"
            disabled={!picked.length || blocked}
            onClick={async () => {
              if (await send({ op: 'testDrafts', names: chosen, client })) reset()
            }}
          >
            <FlaskConical />
            {t('review.start', { count: picked.length })}
          </button>
        ) : (
          <button className="btn" disabled={!picked.length || blocked} onClick={() => decide(true)}>
            <Check />
            {t('review.addUntested')}
          </button>
        )}
      </div>
    </ReviewBar>
  )
}
