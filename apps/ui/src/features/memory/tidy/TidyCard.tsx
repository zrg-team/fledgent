import type { TidyChange, TidyFact, TidySide } from '@fledgent/contracts'
import { ChevronDown, CornerDownRight, FileText, Minus, Plus, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Chip } from '../../../components/Chip'
import { useI18n } from '../../../i18n/I18nProvider'
import { Markdown, Names } from '../../terminals/Markdown'
import { sureOf, tidyIcons } from './model'

/** So many statements are shown at once. */
const few = 4

/** One suggestion: what is wrong, what changes, why, and what to do about it. */
export function TidyCard({
  change: c,
  leaving,
  busy,
  shown,
  apply,
  leave,
  open,
}: {
  change: TidyChange
  /** The user has decided, and it is on its way out. */
  leaving: boolean
  busy: boolean
  /** The user comes back to this one. */
  shown: boolean
  apply: () => void
  leave: () => void
  /** Opens a memory. */
  open: (id: string) => void
}) {
  const { t } = useI18n()
  const item = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (shown) item.current?.scrollIntoView({ block: 'center' })
  }, [])
  const Icon = tidyIcons[c.kind],
    sure = sureOf(c)
  // Nobody has to write these: they are the same each time.
  const own = c.kind === 'list' || c.kind === 'line' || c.kind === 'twice'
  return (
    <li className="tidyItem" data-leaving={leaving || undefined} ref={item}>
      <article className="card tidyCard" data-shown={shown || undefined}>
        <div className="tidyTop">
          <Icon />
          <b>{t(`tidy.kind_${c.kind}`)}</b>
          <span data-tip={t(`tidy.${sure}Tip`)}>
            <Chip tone={sure === 'safe' ? 'good' : 'ask'}>
              {sure === 'safe' && <ShieldCheck />}
              {t(`tidy.${sure}`)}
            </Chip>
          </span>
        </div>
        <Names value={quiet}>
          {own ? (
            <p>{t(`tidy.about_${c.kind as 'list'}`)}</p>
          ) : (
            <div className="memText tidySays">
              <Markdown text={c.summary} />
              {c.reason && c.reason !== c.summary && (
                <small>
                  <Markdown text={c.reason} />
                </small>
              )}
            </div>
          )}
          {c.kind === 'conflict' ? (
            <Against of={c} open={open} />
          ) : (
            <>
              <Notes of={c.notes} open={open} />
              <Facts of={c} />
              <Proof of={c} open={open} />
            </>
          )}
          {c.new && <Whole of={c} />}
        </Names>
        <div className="tidyActs">
          <button className="btn small ghost" disabled={busy} onClick={leave}>
            {t(c.kind === 'conflict' ? 'tidy.leaveBoth' : 'tidy.leave')}
          </button>
          {c.kind !== 'conflict' && (
            <button className="btn small" disabled={busy} onClick={apply}>
              {t(`tidy.do_${c.kind}`)}
            </button>
          )}
        </div>
      </article>
    </li>
  )
}

/** The name of another note inside a text. The notes themselves are buttons beside it. */
const quiet = (name: string): ReactNode => <i className="tidyName">{name.replace(/\.md$/, '')}</i>

/** The memories of a change. Of several, the first one stays and the others go into it. */
function Notes({ of, open }: { of: TidySide[]; open: (id: string) => void }) {
  const { t } = useI18n()
  if (!of.length) return null
  return (
    <ul className="tidyNotes" data-many={of.length > 1 || undefined}>
      {of.map((n, i) => (
        <li key={n.id}>
          {i > 0 && <CornerDownRight />}
          <button className="link" onClick={() => open(n.id)}>
            {n.title}
          </button>
          {of.length > 1 && <small>{t(i ? 'tidy.joins' : 'tidy.stays')}</small>}
        </li>
      ))}
    </ul>
  )
}

/** What disagrees: each memory with its own words. */
function Against({ of: c, open }: { of: TidyChange; open: (id: string) => void }) {
  const { t } = useI18n()
  return (
    <ul className="tidyAgainst">
      {c.notes.map((n) => (
        <li key={n.id}>
          {c.proof
            .filter((p) => p.id === n.id)
            .map((p, i) => (
              <div key={i} className="memText">
                <Markdown text={p.quote} />
              </div>
            ))}
          <button className="link" onClick={() => open(n.id)}>
            <FileText />
            {n.title}
          </button>
        </li>
      ))}
      <li>
        <small>{t('tidy.about_conflict')}</small>
      </li>
    </ul>
  )
}

/** Every statement that goes and every one that is new. Those with a doubt come first. */
function Facts({ of: c }: { of: TidyChange }) {
  const { t } = useI18n()
  const [all, showAll] = useState(false)
  const rows = [
    ...c.gone.map((f) => ({ ...f, way: 'goes' as const })),
    ...c.added.map((f) => ({ ...f, way: 'comes' as const })),
  ]
  if (!rows.length) return null
  const doubts = rows.filter((f) => f.doubt)
  // Memories that say the same differ in their words only, so the words alone would look like a loss.
  const first = c.kind === 'merge' && c.checked ? doubts : rows.length > few ? pick(rows, doubts) : rows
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
                {f.doubt && <em>{t(f.way === 'goes' ? 'tidy.lost' : 'tidy.unproven')}</em>}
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
function Proof({ of: c, open }: { of: TidyChange; open: (id: string) => void }) {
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

/** The memory as it will be. It is only drawn for those who look at it. */
function Whole({ of: { new: now, notes } }: { of: TidyChange }) {
  const { t } = useI18n()
  const [open, show] = useState(false)
  return (
    <details className="tidyWhole" onToggle={(e) => show(e.currentTarget.open)}>
      <summary>
        {t('tidy.whole')}
        <ChevronDown />
      </summary>
      {open && (
        <div className="memText">
          <h4>{now!.head.title ?? notes[0]!.title}</h4>
          <Markdown text={now!.text} />
        </div>
      )}
    </details>
  )
}
