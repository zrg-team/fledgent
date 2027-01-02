import type { Client, GuideDecisions, Mismatch, SyncRule, SyncSide } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { useState } from 'react'
import { ClientLogo } from '../../components/ClientLogo'
import { Toggle } from '../../components/Toggle'
import { Writing } from '../../components/writing/Writing'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { RuleSelect } from '../sync/RuleSelect'
import { empty, join, pick, resolve, type Book } from './model'
import type { Scope } from './Clients'

export type Commit = (edits: GuideDecisions, policy?: string) => Promise<boolean>
function Readers({ list }: { list: Client[] }) {
  const { t } = useI18n()
  const names = list.map((c) => (
    <span key={c} className="igName">
      <ClientLogo c={c} />
    </span>
  ))
  return list.length === 1 ? (
    names
  ) : (
    <details>
      <summary>{t('instructions.clients', { count: list.length })}</summary>
      {names}
    </details>
  )
}
export function Wording({ side, gap }: { side: SyncSide; gap: Mismatch }) {
  const { t } = useI18n()
  const others = gap.sides.filter((s) => s !== side).map((s) => new Set(s.text?.split(/\s+/)))
  return (
    <div className="igWording">
      <Readers list={side.clients} />
      <small>
        {side.places
          .map((p) =>
            [p.file, p.line && t('instructions.line', { line: p.line })].filter(Boolean).join(' · '),
          )
          .join(', ')}
      </small>
      {side.above && <small>{side.above}</small>}
      <p>
        {side.text
          ?.split(/(\s+)/)
          .map((w, i) => (w.trim() && others.some((s) => !s.has(w)) ? <mark key={i}>{w}</mark> : w))}
      </p>
    </div>
  )
}
function Difference({
  gap: g,
  book,
  commit,
  busy,
}: {
  gap: Mismatch
  book: Book
  commit: Commit
  busy: boolean
}) {
  const { t } = useI18n()
  const [writing, write] = useState(false),
    [own, edit] = useState('')
  const separate = book.separate.includes(g)
  const accepted = book.chosen(g)
  return (
    <section className="igCard">
      {g.without.length > 0 && (
        <strong>
          {t(g.state === 'unread' ? 'sync.unread' : 'sync.missing', {
            clients: g.without.map((c) => names[c]).join(', '),
          })}
        </strong>
      )}
      {g.why && <p className="igWarn">{translateText(g.why, t)}</p>}
      {g.whole !== undefined && <small>{t('sync.whole', { count: g.whole })}</small>}
      {g.sides.map((s) => (
        <div key={s.key} className="igSide">
          <Wording side={s} gap={g} />
          {g.how &&
            (accepted === s ? (
              <small className="igGood">
                {t(book.scheduled.has(g.id) ? 'instructions.auto' : 'sync.inUse')}
              </small>
            ) : (
              <button
                className="btn small"
                disabled={busy}
                onClick={() => commit({ ...empty(), picks: [pick(g, s)] })}
              >
                {t('instructions.share')}
              </button>
            ))}
        </div>
      ))}
      {g.how && (
        <div className="igFlex">
          {separate && g.status === 'left' ? (
            <button
              className="link"
              disabled={busy}
              onClick={() => commit({ ...empty(), reopen: [g.id] })}
            >
              {t('instructions.reopen')}
            </button>
          ) : (
            <button
              className="link"
              disabled={busy}
              onClick={() => commit({ ...empty(), separate: [g.id] })}
            >
              {t('instructions.leave')}
            </button>
          )}
          {!writing && (
            <button className="link" disabled={busy} onClick={() => write(true)}>
              {t('instructions.custom')}
            </button>
          )}
        </div>
      )}
      {writing && (
        <>
          <small>{t('instructions.customNote')}</small>
          <Writing
            value={own}
            change={edit}
            label={t('instructions.custom')}
            focus
            placeholder={t('instructions.custom')}
          />
          <div className="igFlex">
            <button className="btn small" onClick={() => write(false)}>
              {t('common.cancel')}
            </button>
            <button
              className="btn primary small"
              disabled={busy || !own.trim()}
              onClick={async () => {
                if (await commit({ ...empty(), separate: [g.id] }, join(book.policy, own.trim())))
                  write(false)
              }}
            >
              {t('instructions.share')}
            </button>
          </div>
        </>
      )}
    </section>
  )
}
type Props = Scope & { commit: Commit; busy: boolean; setAuto: (rule?: SyncRule) => Promise<boolean> }
export function Review({
  mode,
  book,
  a,
  commit,
  busy,
  setAuto,
}: Props & { mode: 'review' | 'decisions' | 'auto' }) {
  const { t } = useI18n()
  const current = a.sync?.rule
  const allowed = (r: SyncRule) =>
    r === 'newer' || (r === 'most' ? book.own.length > 2 : book.own.includes(r))
  const [rule, choose] = useState<SyncRule>(current && allowed(current) ? current : 'newer')
  const [on, toggle] = useState(!!current)
  const [batch, show] = useState(false),
    [query, find] = useState('')
  const [skip, omit] = useState(new Set<string>())
  const [more, expand] = useState(20)
  const auto = mode === 'auto',
    decisions = mode === 'decisions'
  const gaps = decisions
    ? [...book.separate, ...book.shared]
    : auto
      ? [...book.waiting, ...book.shared.filter((g) => book.scheduled.has(g.id))]
      : book.waiting
  const plan = gaps.flatMap((g) => {
    const s = resolve(g, rule, auto)
    return s ? [{ g, s }] : []
  })
  const selected = plan.filter((x) => !skip.has(x.g.id)).slice(0, 500)
  const matches = (g: Mismatch) =>
    [
      g.title,
      ...g.sides.flatMap((s) => [
        s.text,
        ...s.clients.map((c) => names[c]),
        ...s.places.map((p) => p.file),
      ]),
    ]
      .join(' ')
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase())
  const visible = gaps.filter(matches)
  const take = plan.filter((x) => matches(x.g))
  const list = auto || batch ? take : visible
  const actions = auto ? (
    <button
      className="btn primary small"
      disabled={busy || (on === !!current && (!on || rule === current))}
      onClick={() => setAuto(on ? rule : undefined)}
    >
      {t('instructions.apply')}
    </button>
  ) : (
    <button
      className="btn primary small"
      disabled={busy || !selected.length}
      onClick={async () => {
        if (await commit({ ...empty(), picks: selected.map(({ g, s }) => pick(g, s)) })) {
          show(false)
          omit(new Set())
          find('')
        }
      }}
    >
      {t('instructions.use', { count: selected.length })}
    </button>
  )
  return (
    <>
      {auto ? (
        <>
          <div className="igFlex">
            {t('instructions.auto')}
            <Toggle label={t('instructions.auto')} on={on} flip={() => toggle(!on)} />
          </div>
          <p>{t('instructions.policy')}</p>
        </>
      ) : (
        !decisions && gaps.length > 0 && <p>{t('instructions.choose')}</p>
      )}
      {!auto && !decisions && gaps.filter((g) => g.how).length > 1 && (
        <div className="igFlex">
          <button className="btn small" disabled={busy} onClick={() => show(!batch)}>
            {t(batch ? 'common.cancel' : 'instructions.batch')}
          </button>
          {!batch && (
            <button
              className="link"
              disabled={busy}
              onClick={() =>
                commit({
                  ...empty(),
                  separate: gaps
                    .filter((g) => g.how)
                    .slice(0, 500)
                    .map((g) => g.id),
                })
              }
            >
              {t('instructions.leave')} ({Math.min(500, gaps.filter((g) => g.how).length)})
            </button>
          )}
        </div>
      )}
      {(batch || (auto && on)) && (
        <>
          <RuleSelect own={book.own} rule={rule} choose={choose} />
          <small>
            {t('instructions.ready', { count: auto ? plan.length : selected.length })} ·{' '}
            {t('instructions.waiting', { count: gaps.length - (auto ? plan.length : selected.length) })}
          </small>
        </>
      )}
      {(batch || auto) && actions}
      {(!auto || on) && (
        <>
          {gaps.length > 5 && (
            <input
              type="search"
              placeholder={t('instructions.filter')}
              aria-label={t('instructions.filter')}
              value={query}
              onChange={(e) => find(e.target.value)}
            />
          )}
          {!list.length && <p>{t(query ? 'common.filterNone' : 'instructions.done')}</p>}
          {batch || auto
            ? take.slice(0, more).map(({ g, s }) => (
                <div className="igCard" key={g.id}>
                  {!auto && (
                    <label className="igName">
                      <input
                        type="checkbox"
                        checked={selected.some((x) => x.g.id === g.id)}
                        onChange={(e) => {
                          const next = new Set(skip)
                          if (e.target.checked) next.delete(g.id)
                          else next.add(g.id)
                          omit(next)
                        }}
                      />
                      {g.title}
                    </label>
                  )}
                  <Wording gap={g} side={s} />
                  <small>
                    {t('sync.tell', {
                      clients: book.own
                        .filter((c) => !s.clients.includes(c))
                        .map((c) => names[c])
                        .join(', '),
                    })}
                  </small>
                </div>
              ))
            : visible
                .slice(0, more)
                .map((g) => <Difference key={g.id} gap={g} book={book} commit={commit} busy={busy} />)}
          {list.length > more && (
            <button className="link" onClick={() => expand(more + 30)}>
              {t('common.showMore')}
            </button>
          )}
        </>
      )}
    </>
  )
}
