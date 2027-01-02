import { maxGuideText, type Client, type GuideFile, type View } from '@fledgent/contracts'
import { ArrowLeftRight, ChevronRight, FileText, UsersRound } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ClientLogo } from '../../components/ClientLogo'
import { Pick } from '../../components/Pick'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { GuideDetails } from '../guides/GuideDetails'
import { shortName } from '../guides/model'
import { comparison, filesFor, nativeSide, type Book } from './model'
import type { Ctx } from '../../app/context'

export type Scope = { a: View; book: Book }
export function ClientPick({
  a,
  book,
  client,
  label,
  choose,
  children,
}: Scope & { client?: Client; label: string; choose: (c: Client) => void; children?: ReactNode }) {
  const { t } = useI18n()
  if (!book.own.length) return null
  if (book.own.length === 1 && client)
    return (
      <span className="igName">
        <ClientLogo c={client} />
      </span>
    )
  return (
    <Pick<Client | ''>
      label={label}
      name="igPick"
      align="right"
      chosen={client ?? ''}
      choose={(id) => {
        if (id) choose(id)
      }}
      items={book.own.map((c) => ({
        id: c,
        name: names[c],
        mark: <ClientLogo c={c} bare />,
        about: [
          t('common.sessions', { count: a.scan.totals[c] }),
          ...filesFor(book.files, c).map((f) => f.label),
        ].join(' · '),
      }))}
      search={{ placeholder: t('instructions.find'), empty: t('common.filterNone') }}
    >
      {children}
    </Pick>
  )
}
export function HeaderClients({ a, book, open }: Scope & { open: (c: Client) => void }) {
  const { t } = useI18n()
  if (!book.own.length) return <small>{t('instructions.noSessions')}</small>
  if (book.own.length === 1)
    return (
      <button className="igName" onClick={() => open(book.own[0])}>
        <ClientLogo c={book.own[0]} />
        <ChevronRight />
      </button>
    )
  return (
    <ClientPick a={a} book={book} label={t('instructions.client')} choose={open}>
      <span className="igFaces">
        {book.own.slice(0, 3).map((c) => (
          <ClientLogo key={c} c={c} bare />
        ))}
      </span>
      {t('instructions.clients', { count: book.own.length })}
    </ClientPick>
  )
}
export const limited = (files: GuideFile[]) =>
  files.some((f) => !f.text || f.text.length >= maxGuideText)
export function Sources({ book, ctx, client }: { book: Book; ctx: Ctx; client?: Client }) {
  const { t } = useI18n()
  const files = client ? filesFor(book.files, client) : book.files
  const [path, select] = useState('')
  const current = files.find((f) => f.path === path)
  if (!files.length) return <p>{t('instructions.noFile')}</p>
  return (
    <>
      {files.map((f) => (
        <button
          className="igRow"
          key={f.path}
          aria-expanded={path === f.path}
          onClick={() => select(path === f.path ? '' : f.path)}
        >
          <FileText />
          <span>
            {shortName(f, t)}
            <small>
              {f.clients
                .filter((c) => book.own.includes(c))
                .map((c) => names[c])
                .join(' · ')}
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
      {current && <GuideDetails f={current} ctx={ctx} audience={book.own} />}
    </>
  )
}
export function Clients({
  ctx,
  book,
  client,
  choose,
  preview,
}: {
  ctx: Ctx
  book: Book
  client?: Client
  choose: (c: Client) => void
  preview: (c: Client) => void
}) {
  const { t } = useI18n()
  const [query, find] = useState('')
  if (!client) {
    const results = book.own.filter((c) =>
      [names[c], ...filesFor(book.files, c).map((f) => f.label)]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    return (
      <>
        <p>{t('instructions.intro')}</p>
        <input
          type="search"
          placeholder={t('instructions.find')}
          aria-label={t('instructions.find')}
          value={query}
          onChange={(e) => find(e.target.value)}
        />
        {!results.length && <p>{t('common.filterNone')}</p>}
        {results.map((c) => (
          <button key={c} className="igRow" onClick={() => choose(c)}>
            <ClientLogo c={c} bare />
            <span>
              {names[c]}
              <small>
                {[
                  t('common.sessions', { count: ctx.a.scan.totals[c] }),
                  ...filesFor(book.files, c).map((f) => f.label),
                ].join(' · ')}
              </small>
            </span>
            <ChevronRight />
          </button>
        ))}
      </>
    )
  }
  const extra = book.additions(client)
  return (
    <>
      <ClientPick
        a={ctx.a}
        book={book}
        client={client}
        label={t('common.chooseClient')}
        choose={choose}
      />
      <button className="btn small" onClick={() => preview(client)}>
        {t('instructions.preview')}
        <ChevronRight />
      </button>
      <h3>{t('guides.own')}</h3>
      <pre>{book.policy || t('instructions.empty')}</pre>
      {extra && (
        <>
          <h3>{t('instructions.added')}</h3>
          <pre>{extra}</pre>
        </>
      )}
      <h3>{t('instructions.local')}</h3>
      <Sources key={client} book={book} ctx={ctx} client={client} />
    </>
  )
}
export function Compare({ book, a, open }: Scope & { open: (c: Client) => void }) {
  const { t } = useI18n()
  const [pair, set] = useState(book.own.slice(0, 2))
  const [from, to] = pair
  const reverse = () => set([to, from])
  const rows = comparison(book, from, to)
  const resolved = book.shared.filter((g) => nativeSide(g, from) !== nativeSide(g, to))
  return (
    <>
      <div className="igCompare">
        <ClientPick
          a={a}
          book={book}
          client={from}
          label={t('instructions.from')}
          choose={(c) => (c === to ? reverse() : set([c, to]))}
        />
        <button
          className="iconBtn small"
          aria-label={t('instructions.reverse')}
          data-tip={t('instructions.reverse')}
          onClick={reverse}
        >
          <ArrowLeftRight />
        </button>
        <ClientPick
          a={a}
          book={book}
          client={to}
          label={t('instructions.to')}
          choose={(c) => (c === from ? reverse() : set([from, c]))}
        />
      </div>
      {([from, to].some((c) => limited(filesFor(book.files, c))) ||
        book.gaps.some((g) => g.state === 'unread' && g.without.some((c) => pair.includes(c)))) && (
        <p className="igWarn">{t('instructions.partial')}</p>
      )}
      {rows.length === 0 && <p>{t('instructions.same')}</p>}
      {rows.map((g) => (
        <section key={g.id} className="igCard">
          <strong>{g.title}</strong>
          {pair.map((c) => {
            const s = nativeSide(g, c)
            return (
              <div key={c}>
                <small>{names[c]}</small>
                <p>{s?.text ?? s?.places.map((p) => p.file).join(', ') ?? t('instructions.missing')}</p>
              </div>
            )
          })}
        </section>
      ))}
      {resolved.length > 0 && (
        <details>
          <summary>
            {t('instructions.shared')} · {resolved.length}
          </summary>
          {resolved.map((g) => (
            <section key={g.id} className="igCard">
              <strong>{t('instructions.unified')}</strong>
              <p>{book.chosen(g)?.text}</p>
              {pair.map((c) => (
                <div key={c}>
                  <small>
                    {names[c]} · {t('instructions.local')}
                  </small>
                  <p>{nativeSide(g, c)?.text ?? t('instructions.missing')}</p>
                </div>
              ))}
            </section>
          ))}
        </details>
      )}
      <button className="btn small" onClick={() => open(to)}>
        <UsersRound />
        {names[to]}
        <ChevronRight />
      </button>
    </>
  )
}
