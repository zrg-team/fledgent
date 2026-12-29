import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { TestProgress } from '../../components/TestProgress'
import { useI18n } from '../../i18n/I18nProvider'
import { running } from '../../lib/evaluation'
import { open, type Row } from '../../lib/newSkills'
import { TestNote } from '../grow/TestNote'
import { ReviewBar, ReviewCard } from '../grow/ReviewCard'
import { DraftList } from './DraftList'
import { TestBar } from './TestBar'

/**
 * New skills from documents: written, then tested by a client, then added when they help. An
 * agent that learns by itself goes this way alone, and then the page only shows how far it is.
 */
export function Review({
  ctx,
  rows,
  shown,
  show,
}: {
  ctx: Ctx
  rows: Row[]
  /** The one whose details are open. */
  shown: string
  show: (name: string) => void
}) {
  const { t } = useI18n()
  const { a } = ctx
  const [chosen, choose] = useState<Record<string, boolean>>({})
  const auto = !!a.grow?.documents,
    run = running(a, 'documents'),
    busy = !!run || !!a.documents?.queue
  const isPicked = (name: string) => {
    const row = rows.find((r) => r.name === name)
    return !!row?.draft && (chosen[name] ?? open(row))
  }
  const count = (...states: Row['state'][]) => rows.filter((r) => states.includes(r.state)).length
  return (
    <ReviewCard
      title={t('review.title')}
      about={t(auto ? 'review.autoHint' : 'review.hint')}
      path={{ drafted: rows.length, tested: count('added', 'same'), added: count('added') }}
    >
      <TestNote a={a} as={Notice} />
      <DraftList
        rows={rows}
        shown={shown}
        show={show}
        {...(!auto &&
          !busy && {
            isPicked,
            pick: (names: string[], on: boolean) =>
              choose({ ...chosen, ...Object.fromEntries(names.map((n) => [n, on])) }),
          })}
      />
      {auto ? (
        run && (
          <ReviewBar>
            <TestProgress run={run} />
          </ReviewBar>
        )
      ) : (
        <TestBar
          ctx={ctx}
          picked={rows.filter((r) => isPicked(r.name))}
          drafts={rows.filter((r) => r.draft)}
          reset={() => choose({})}
        />
      )}
    </ReviewCard>
  )
}
