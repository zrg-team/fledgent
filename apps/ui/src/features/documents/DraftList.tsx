import { Check, ChevronRight, Circle, Clock, LoaderCircle, Minus, TriangleAlert } from 'lucide-react'
import { OpenRow } from '../../components/details/OpenRow'
import { Gain } from '../../components/Gain'
import { useI18n } from '../../i18n/I18nProvider'
import { byFile, type Row } from '../../lib/newSkills'

const looks = {
  new: { icon: Circle },
  waiting: { icon: Clock },
  testing: { icon: LoaderCircle, tone: 'good', turns: true },
  added: { icon: Check, tone: 'good' },
  same: { icon: Minus },
  failed: { icon: TriangleAlert, tone: 'warn' },
} as const

/** All new skills at a glance, under the document they come from. */
export function DraftList({
  rows,
  shown,
  show,
  isPicked,
  pick,
}: {
  rows: Row[]
  shown: string
  show: (name: string) => void
  /** Without these the list can only be read. */
  isPicked?: (name: string) => boolean
  pick?: (names: string[], on: boolean) => void
}) {
  const { t } = useI18n()
  const drafts = rows.filter((r) => r.draft).map((r) => r.name)
  function stateOf({ state, step, steps, before, after }: Row) {
    if (state === 'testing') return t('review.state_testing', { step, steps })
    return (
      <>
        {t(`review.state_${state}`)}
        {state === 'added' && before !== undefined && after !== undefined && (
          <>
            {' · '}
            <Gain from={before} to={after} />
          </>
        )}
      </>
    )
  }
  return (
    <div className="draftList">
      {pick && isPicked && drafts.length > 1 && (
        <label className="draftAll">
          <input
            type="checkbox"
            checked={drafts.every(isPicked)}
            onChange={(e) => pick(drafts, e.target.checked)}
          />
          {t('review.selectAll')}
        </label>
      )}
      {byFile(rows).map(([file, group]) => (
        <section key={file} aria-label={file}>
          <h3 title={file}>{file}</h3>
          <ul className="rowList">
            {group.map((row) => (
              <OpenRow
                key={row.name}
                {...looks[row.state]}
                before={
                  pick &&
                  isPicked &&
                  row.draft && (
                    <input
                      type="checkbox"
                      aria-label={t('review.select', { name: row.label })}
                      checked={isPicked(row.name)}
                      onChange={(e) => pick([row.name], e.target.checked)}
                    />
                  )
                }
                name={row.label}
                about={
                  <>
                    {stateOf(row)}
                    {row.update && ' · ' + t('documents.update')}
                  </>
                }
                chosen={row.name === shown}
                open={() => show(row.name)}
              >
                <ChevronRight />
              </OpenRow>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
