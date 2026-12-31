import { ChevronDown, FileText, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'
import { Markdown, Names } from '../../terminals/Markdown'
import { tidyIcons, tokensTo, type Made } from './model'
import { NewWords } from './NewWords'
import { Facts, Proof, quiet } from './TidyFacts'

const few = 5

/** What was made of some memories. Each one shows what has changed, and leads back to the old version. */
export function Versions({
  list,
  nameOf,
  busy,
  undo,
  open,
  own = false,
}: {
  /** The last one first. */
  list: Made[]
  nameOf?: (place: string) => string
  busy: boolean
  undo: (tokens: string[]) => void
  open: (id: string) => void
  /** All of them are about the memory that is open. */
  own?: boolean
}) {
  const { t } = useI18n()
  const [all, showAll] = useState(false),
    [seen, see] = useState('')
  return (
    <>
      <ul className="rowList tidyDone">
        {(all ? list : list.slice(0, few)).map((d) => (
          <Version
            key={d.token}
            of={d}
            newer={tokensTo(d, list)}
            place={nameOf?.(d.place)}
            seen={seen === d.token}
            see={() => see(seen === d.token ? '' : d.token)}
            {...{ busy, undo, open, own }}
          />
        ))}
      </ul>
      {!all && list.length > few && (
        <button className="link" onClick={() => showAll(true)}>
          {t('tidy.allFacts', { count: list.length })}
        </button>
      )}
    </>
  )
}

function Version({
  of: d,
  newer: tokens,
  place,
  seen,
  see,
  busy,
  undo,
  open,
  own,
}: {
  of: Made
  /** What goes with it when the version before it comes back. */
  newer: string[]
  place?: string
  seen: boolean
  see: () => void
  busy: boolean
  undo: (tokens: string[]) => void
  open: (id: string) => void
  own: boolean
}) {
  const { t, fmt } = useI18n()
  const Icon = tidyIcons[d.kind],
    { id, notes } = d,
    also = tokens.length - 1
  const what =
      d.kind === 'merge'
        ? t('tidy.done_merge', { count: d.less })
        : d.kind === 'words'
          ? t('tidy.done_words', { count: d.count ?? 1 })
          : t(`tidy.done_${d.kind}`),
    // "04:37 PM" stays in one line.
    when = fmt.moment(d.at).replaceAll(' ', '\u00a0')
  const restore = also ? t('tidy.restoreAlso', { count: also }) : t('tidy.restore')
  return (
    <li>
      <div className="row">
        <Icon />
        <button className="tidyOpen" aria-expanded={seen} onClick={see}>
          <b>
            {own || notes ? what : d.title}
            <ChevronDown />
          </b>
          {d.summary && <small className={seen ? undefined : 'cut'}>{d.summary}</small>}
          <small>
            {[!own && !notes && what, place, when].filter(Boolean).join(' · ')}
            {d.auto && (
              <em className="autoTag" data-tip={t('tidy.tagHint')}>
                {t('grow.tag')}
              </em>
            )}
            {d.guess && (
              <em className="autoTag" data-guess data-tip={t('tidy.guessTip')}>
                {t('tidy.guess')}
              </em>
            )}
          </small>
        </button>
        <button
          className="iconBtn small"
          aria-label={restore}
          data-tip={restore}
          disabled={busy}
          onClick={() => undo(tokens)}
        >
          <RotateCcw />
        </button>
      </div>
      {seen && (
        <div className="tidyMore">
          <Names value={quiet}>
            {d.reason && d.reason !== d.summary && (
              <div className="memText">
                <Markdown text={d.reason} />
              </div>
            )}
            {/* Those of earlier days have not kept it. */}
            {!d.gone.length && !d.added.length && <small>{t('tidy.noFacts')}</small>}
            {notes ? (
              <NewWords notes={notes} words={d.added} open={open} />
            ) : (
              <Facts of={d} checked made />
            )}
            <Proof of={d} open={open} />
          </Names>
          {notes && d.count! > notes.length && <small>{t('tidy.moreWords')}</small>}
          {also > 0 && <small>{restore}</small>}
          <div className="tidyActs">
            {!own && id && (
              <button className="btn small ghost" onClick={() => open(id)}>
                <FileText />
                {t('tidy.openNow')}
              </button>
            )}
            <button className="btn small" disabled={busy} onClick={() => undo(tokens)}>
              <RotateCcw />
              {t('tidy.restore')}
            </button>
          </div>
        </div>
      )}
    </li>
  )
}
