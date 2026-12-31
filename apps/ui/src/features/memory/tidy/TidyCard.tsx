import type { TidyChange, TidySide } from '@fledgent/contracts'
import { Check, ChevronDown, CornerDownRight, FileText, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Chip } from '../../../components/Chip'
import { useI18n } from '../../../i18n/I18nProvider'
import { Markdown, Names } from '../../terminals/Markdown'
import { sureOf, tidyIcons } from './model'
import { NewWords } from './NewWords'
import { Facts, Proof, quiet } from './TidyFacts'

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
  /** Makes it. Of memories that disagree, the one at this place is right. */
  apply: (right?: number) => void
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
  const own = c.kind === 'list' || c.kind === 'line' || c.kind === 'twice',
    words = c.kind === 'words'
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
          ) : words ? (
            <p>{t('tidy.about_words', { count: c.notes.length })}</p>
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
            <Against of={c} busy={busy} right={apply} open={open} />
          ) : words ? (
            <NewWords notes={c.notes} words={c.added} open={open} />
          ) : (
            <>
              <Notes of={c.notes} open={open} />
              <Facts of={c} checked={c.checked} />
              <Proof of={c} open={open} />
            </>
          )}
          {c.new && <Whole of={c} />}
        </Names>
        <div className="tidyActs">
          <button className="btn small ghost" disabled={busy} onClick={leave}>
            {t(c.kind === 'conflict' ? 'tidy.leaveBoth' : words ? 'tidy.leaveWords' : 'tidy.leave')}
          </button>
          {c.kind !== 'conflict' && (
            <button className="btn small" disabled={busy} onClick={() => apply()}>
              {t(`tidy.do_${c.kind}`)}
            </button>
          )}
        </div>
      </article>
    </li>
  )
}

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

/** What disagrees: each memory with its own words. One click says which one is right. */
function Against({
  of: c,
  busy,
  right,
  open,
}: {
  of: TidyChange
  busy: boolean
  right: (at: number) => void
  open: (id: string) => void
}) {
  const { t } = useI18n()
  const picks = c.picks ?? []
  return (
    <ul className="tidyAgainst">
      {c.notes.map((n, at) => (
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
          {picks.includes(at) && (
            <button className="btn small" disabled={busy} onClick={() => right(at)}>
              <Check />
              {t('tidy.right')}
            </button>
          )}
        </li>
      ))}
      <li>
        <small>{t(picks.length ? 'tidy.about_pick' : 'tidy.about_conflict')}</small>
      </li>
    </ul>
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
