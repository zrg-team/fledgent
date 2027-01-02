import { maxInstructions, type Client, type GuideDecisions, type SyncRule } from '@fledgent/contracts'
import {
  ArrowLeftRight,
  CheckCheck,
  ChevronRight,
  Copy,
  Eye,
  FileText,
  History,
  ListChecks,
  RefreshCw,
  UsersRound,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { EditText } from '../../components/EditText'
import { useI18n } from '../../i18n/I18nProvider'
import { useGuides } from '../guides/useGuides'
import { bookOf, empty, splitDocument, suspect, type Book } from './model'
import { Clients, Compare, HeaderClients, Sources } from './Clients'
import { RequestPreview } from './RequestPreview'
import { Review, Wording, type Commit } from './Review'

type Panel =
  | 'preview'
  | 'client'
  | 'compareTitle'
  | 'reviewTitle'
  | 'decisions'
  | 'auto'
  | 'sources'
  | 'history'
  | 'draft'
type Draft = { base: Book; value: string } & ReturnType<typeof suspect>
// A draft belongs to this project and window. Leaving the tab must not send it to a client.
const drafts = new Map<string, Draft>()
function changedSince(base: Book, now: Book) {
  return (
    base.unified !== now.unified ||
    base.gaps.length !== now.gaps.length ||
    base.gaps.some((gap, i) => gap.id !== now.gaps[i].id || gap.status !== now.gaps[i].status)
  )
}
export function Instructions({ ctx }: { ctx: Ctx }) {
  const { a } = ctx,
    { t } = useI18n()
  const data = useGuides(a.id, a.version, true)
  const book = useMemo(() => (data?.book ? bookOf(a, data) : undefined), [a, data])
  if (!book) return <p>{t(data ? 'instructions.unavailable' : 'common.reading')}</p>
  return <Document key={a.id} ctx={ctx} book={book} />
}
function Document({ ctx, book }: { ctx: Ctx; book: Book }) {
  const { a } = ctx,
    { t } = useI18n()
  const [panel, show] = useState<Panel>(),
    [client, select] = useState<Client>()
  const [editing, focus] = useState(false),
    [busy, wait] = useState(false)
  const [draft, hold] = useState(() => drafts.get(a.id))
  const began = useRef<Book | undefined>(undefined)
  const [notice, warn] = useState('')
  const [last, remember] = useState<{ edits: GuideDecisions; text: string; expected: string }>()
  const own = book.own,
    active = client && own.includes(client) ? client : undefined
  const open = (p: Panel, c?: Client) => {
    select(c)
    show(p)
  }
  const close = () => show(undefined)
  const rememberDraft = (d?: Draft) => {
    if (d) drafts.set(a.id, d)
    else drafts.delete(a.id)
    hold(d)
  }
  const reset = () => {
    rememberDraft()
    warn('')
    close()
  }
  const problem = (text: string) => {
    const over = text.length - maxInstructions
    return over > 0 ? t('common.tooLong', { count: over }) : undefined
  }
  async function send(text: string, edits?: GuideDecisions, previous = book.policy) {
    const message = problem(text)
    if (message) {
      warn(message)
      return false
    }
    wait(true)
    warn('')
    try {
      const ok = await ctx.submit({
        op: 'instructions',
        id: a.id,
        version: a.version,
        text,
        previous,
        decisions: edits,
      })
      if (ok) {
        rememberDraft()
        remember(undefined)
      }
      return ok
    } finally {
      wait(false)
    }
  }
  const commit: Commit = async (edits, policy = book.policy) => {
    const reverse = empty()
    for (const id of [...edits.picks.map((p) => p.gap), ...edits.separate, ...edits.reopen]) {
      const g = book.gaps.find((g) => g.id === id),
        s = g && book.chosen(g)
      if (s && !book.scheduled.has(id)) reverse.picks.push({ gap: id, side: s.key })
      else if (g?.status === 'left') reverse.separate.push(id)
      else reverse.reopen.push(id)
    }
    if (!(await send(policy, edits))) return false
    remember({ edits: reverse, text: book.policy, expected: policy })
    return true
  }
  async function save(value: string) {
    const base = began.current ?? draft?.base ?? book
    const { text, separate } = splitDocument(base, value)
    const matches = suspect(base, text)
    if (changedSince(base, book) || matches.conflicts.length || matches.common.length) {
      rememberDraft({ base, value, ...matches })
      open('draft')
      return true
    }
    const ok = await send(text, separate.length ? { ...empty(), separate } : undefined, base.policy)
    if (!ok) rememberDraft({ base, value, ...matches })
    return ok
  }
  async function accept(d: Draft) {
    const { text, separate } = splitDocument(d.base, d.value)
    const ids = [...new Set([...separate, ...d.conflicts])]
    const ok = ids.length ? await commit({ ...empty(), separate: ids }, text) : await send(text)
    if (ok) close()
  }
  async function setAuto(rule?: SyncRule) {
    wait(true)
    try {
      const ok = await ctx.send({ op: 'syncAuto', rule, project: true })
      if (ok) {
        remember(undefined)
        close()
      }
      return ok
    } finally {
      wait(false)
    }
  }
  const noChange = busy || !!draft
  const count = book.waiting.length,
    auto = !!a.sync?.rule
  const stale = draft && changedSince(draft.base, book)
  const status = t(
    busy
      ? 'instructions.saving'
      : editing
        ? 'instructions.editing'
        : draft
          ? 'instructions.draft'
          : 'instructions.saved',
  )
  const controls = { book, a, busy: noChange, commit, setAuto }
  const preview = () => {
    if (panel === 'preview') close()
    else open('preview')
  }
  const openClient = (c: Client) => open('client', c)
  const decisions = () => open('decisions')
  return (
    <article className="igPage">
      <header className="igFlex">
        <h1>{t('instructions.title')}</h1>
        {own.length > 1 && (
          <div className="igTools">
            <button className="btn small" data-active={auto} onClick={() => open('auto')}>
              <RefreshCw />
              {t(auto ? 'instructions.autoOn' : 'instructions.autoOff')}
            </button>
            {count > 0 && (
              <button className="btn primary small" onClick={() => open('reviewTitle')}>
                {t('instructions.review', { count })}
                <ChevronRight />
              </button>
            )}
          </div>
        )}
      </header>
      <div className="igFlex igAccess">
        <button className="btn small igPreview" aria-expanded={panel === 'preview'} onClick={preview}>
          <Eye />
          {t('instructions.preview')}
        </button>
        <div className="igTools">
          <HeaderClients a={a} book={book} open={openClient} />
          {own.length > 1 && (
            <button className="igName" onClick={() => open('compareTitle')}>
              <ArrowLeftRight />
              {t('instructions.compare')}
            </button>
          )}
        </div>
      </div>
      <div className="igFlex igHead">
        <strong>{t('instructions.unified')}</strong>
        <div className="igTools">
          <small role="status">
            <CheckCheck />
            {status}
          </small>
          <button
            className="iconBtn small"
            data-tip={t('instructions.history')}
            aria-label={t('instructions.history')}
            onClick={() => open('history')}
          >
            <History />
          </button>
          <button
            className="iconBtn small"
            data-tip={t('instructions.copy')}
            aria-label={t('instructions.copy')}
            disabled={!book.unified}
            onClick={() => ctx.copy(book.unified)}
          >
            <Copy />
          </button>
        </div>
      </div>
      {draft && (
        <button className="igRow igWarn" onClick={() => open('draft')}>
          {t('instructions.draft')}
          <ChevronRight />
        </button>
      )}
      {notice && (
        <p role="alert" className="igWarn">
          {notice}
        </p>
      )}
      <div
        className="igEditor"
        onKeyDownCapture={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            e.stopPropagation()
            ;(e.target as HTMLElement).blur()
          }
        }}
        onFocusCapture={(e) => {
          if (e.target.isContentEditable) {
            began.current ??= draft?.base ?? book
            focus(true)
          }
        }}
      >
        <EditText
          label={t('instructions.unified')}
          value={draft?.value ?? book.content}
          placeholder={t('instructions.write')}
          styled
          lines
          problem={(next) => problem(splitDocument(began.current ?? book, next).text)}
          save={save}
          left={() => {
            began.current = undefined
            focus(false)
          }}
        />
      </div>
      {book.common.length > 0 && (
        <details className="igCommon" open>
          <summary>
            {t('instructions.common')} · {book.common.length}
          </summary>
          <pre>{book.common.join('\n\n')}</pre>
        </details>
      )}
      <small>{t('instructions.start')}</small>
      {last && last.expected === book.policy && (
        <div className="igFlex igReceipt">
          {t('instructions.changed')}
          <button
            className="link"
            disabled={noChange}
            onClick={() => send(last.text, last.edits, last.expected)}
          >
            {t('instructions.undo')}
          </button>
        </div>
      )}
      <div className="igRows">
        {count > 0 && (
          <button className="igRow igWarn" onClick={() => open('reviewTitle')}>
            <ListChecks />
            <span>{t('sync.asks', { count })}</span>
            <small className="cut">
              {book.waiting
                .slice(0, 2)
                .map((g) => g.title)
                .join(' · ')}
            </small>
            <ChevronRight />
          </button>
        )}
        {[book.separate, book.shared].map(
          (rows, i) =>
            rows.length > 0 && (
              <button key={i} className="igRow" onClick={decisions}>
                {i ? <RefreshCw /> : <ArrowLeftRight />}
                <span>
                  {t(i ? 'instructions.shared' : 'instructions.separate')} · {rows.length}
                </span>
                <small className="cut">
                  {rows
                    .slice(0, 2)
                    .map((g) => g.title)
                    .join(' · ')}
                </small>
                <ChevronRight />
              </button>
            ),
        )}
      </div>
      <footer className="igFlex">
        <div className="igTools">
          {book.files.length > 0 && (
            <button className="igName" onClick={() => open('sources')}>
              <FileText />
              {t('guides.files', { count: book.files.length })}
            </button>
          )}
          {own.length > 1 && (
            <button className="igName" onClick={() => open('client')}>
              <UsersRound />
              {t('common.allClients')}
            </button>
          )}
        </div>
        {book.separate.length + book.shared.length > 0 && (
          <button className="igName" onClick={decisions}>
            <History />
            {t('instructions.decisions')}
          </button>
        )}
      </footer>
      {panel && (
        <DetailsPanel name="igPanel" of={panel} close={close}>
          <h2>{t(`instructions.${panel}`)}</h2>
          {notice && <p className="igWarn">{notice}</p>}
          {draft && panel !== 'draft' && (
            <button className="link" onClick={() => open('draft')}>
              {t('instructions.draft')}
            </button>
          )}
          {panel === 'preview' && (
            <RequestPreview
              key={[active ?? 'all', ...own].join()}
              book={book}
              a={a}
              initial={active}
              copy={ctx.copy}
              held={!!draft}
            />
          )}
          {panel === 'client' && (
            <Clients
              book={book}
              ctx={ctx}
              client={active}
              choose={openClient}
              preview={(c) => open('preview', c)}
            />
          )}
          {panel === 'compareTitle' && own.length > 1 && (
            <Compare key={own.join()} book={book} a={a} open={openClient} />
          )}
          {panel === 'sources' && <Sources ctx={ctx} book={book} />}
          {(panel === 'auto' || panel === 'reviewTitle' || panel === 'decisions') && (
            <Review {...controls} mode={panel === 'reviewTitle' ? 'review' : panel} />
          )}
          {panel === 'history' && (
            <>
              <small>{t('instructions.restoreNote')}</small>
              {!book.history.length && <p>{t('instructions.none')}</p>}
              {book.history.map((text, i) => (
                <details key={i}>
                  <summary>
                    {t('instructions.earlier')} · {i + 1}
                  </summary>
                  <pre>{text || t('instructions.blank')}</pre>
                  <button
                    className="btn small"
                    disabled={noChange}
                    onClick={async () => {
                      if (await send(text)) close()
                    }}
                  >
                    {t('instructions.restore')}
                  </button>
                </details>
              ))}
            </>
          )}
          {panel === 'draft' && draft && (
            <>
              <p className="igWarn">{t(stale ? 'instructions.stale' : 'instructions.draftNote')}</p>
              <pre>{draft.value}</pre>
              {stale && (
                <>
                  <strong>{t('instructions.unified')}</strong>
                  <pre>{book.unified}</pre>
                </>
              )}
              {draft.common.length > 0 && (
                <>
                  <strong>{t('instructions.common')}</strong>
                  <pre>{draft.common.join('\n\n')}</pre>
                </>
              )}
              {!!draft.conflicts.length && <small>{t('instructions.customNote')}</small>}
              {draft.base.gaps
                .filter((g) => draft.conflicts.includes(g.id))
                .map((g) => (
                  <div className="igCard" key={g.id}>
                    {g.sides.map((s) => (
                      <Wording key={s.key} side={s} gap={g} />
                    ))}
                  </div>
                ))}
              <button
                className="btn primary small"
                disabled={busy || !!stale}
                onClick={() => accept(draft)}
              >
                {t('instructions.accept')}
              </button>
              <div className="igFlex">
                <button className="link" onClick={() => ctx.copy(draft.value)}>
                  {t('common.copy')}
                </button>
                <button className="link" onClick={reset}>
                  {t('instructions.discard')}
                </button>
              </div>
            </>
          )}
        </DetailsPanel>
      )}
    </article>
  )
}
