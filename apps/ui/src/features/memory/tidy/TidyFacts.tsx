import type { TidyChange, TidyFact } from '@fledgent/contracts'
import { ChevronDown, FileText, Minus, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'
import { Markdown } from '../../terminals/Markdown'

/** So many statements are shown at once. */
const few = 4

/** What a change does to a memory, before and after it was made. */
export type Differs = Pick<TidyChange, 'kind' | 'gone' | 'added' | 'proof'>

/** The name of another note inside a text. The notes themselves are buttons beside it. */
export const quiet = (name: string): ReactNode => <i className="tidyName">{name.replace(/\.md$/, '')}</i>

/** Every statement that goes and every one that is new. Those with a doubt come first. */
export function Facts({
  of: c,
  checked,
  made,
}: {
  of: Differs
  /** Somebody has compared both versions. */
  checked: boolean
  /** It was done already. */
  made?: boolean
}) {
  const { t } = useI18n()
  const [all, showAll] = useState(false)
  const rows = [
    ...c.gone.map((f) => ({ ...f, way: 'goes' as const })),
    ...c.added.map((f) => ({ ...f, way: 'comes' as const })),
  ]
  if (!rows.length) return null
  const doubts = rows.filter((f) => f.doubt)
  // Memories that say the same differ in their words only, so the words alone would look like a loss.
  const first = c.kind === 'merge' && checked ? doubts : rows.length > few ? pick(rows, doubts) : rows
  const shown = all ? rows : first
  return (
    <div className="tidyFacts">
      {shown.length > 0 && (
        <ul>
          {shown.map((f, i) => (
            <li key={i} data-way={f.way} data-doubt={f.doubt}>
              {f.way === 'goes' ? (
                <Minus role="img" aria-label={t('tidy.goes')} />
              ) : (
                <Plus role="img" aria-label={t('tidy.comes')} />
              )}
              <div className="memText">
                <Part of={f} />
                {f.doubt && (
                  <em>{t(f.way === 'comes' ? 'tidy.unproven' : made ? 'tidy.wasLost' : 'tidy.lost')}</em>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!all && shown.length < rows.length && (
        <button className="link" onClick={() => showAll(true)}>
          {t(shown.length ? 'tidy.allFacts' : 'tidy.wording', { count: rows.length })}
          <ChevronDown />
        </button>
      )}
    </div>
  )
}
/** The first few in their order, with every doubt among them. */
function pick<T>(rows: T[], doubts: T[]) {
  const chosen = new Set([...doubts, ...rows].slice(0, Math.max(few, doubts.length)))
  return rows.filter((r) => chosen.has(r))
}
function Part({ of: f }: { of: TidyFact }) {
  const { t } = useI18n()
  if (f.part === 'file') return <code>{f.text}</code>
  return (
    <>
      {f.part !== 'text' && <small>{t(`tidy.part_${f.part}`)}</small>}
      <Markdown text={f.part === 'line' ? f.text.replace(/^[-*+]\s+/, '') : f.text} />
    </>
  )
}

/** What another memory says, word for word. */
export function Proof({ of: c, open }: { of: Differs; open: (id: string) => void }) {
  const { t } = useI18n()
  if (!c.proof.length) return null
  return (
    <div className="tidyProof">
      <small>{t('tidy.proof')}</small>
      {c.proof.map((p, i) => (
        <blockquote key={i}>
          <div className="memText">
            <Markdown text={p.quote} />
          </div>
          <button className="link" onClick={() => open(p.id)}>
            <FileText />
            {p.title}
          </button>
        </blockquote>
      ))}
    </div>
  )
}
