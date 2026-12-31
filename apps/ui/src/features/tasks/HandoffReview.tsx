import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRightLeft,
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  FileCode,
  FilePlus2,
  FileText,
  Forward,
  Link2Off,
  Pencil,
  RefreshCw,
} from 'lucide-react'
import { ClientLogo } from '../../components/ClientLogo'
import { Modal } from '../../components/Modal'
import { localizeSample } from '../../demo/localize'
import { useI18n } from '../../i18n/I18nProvider'
import { demo } from '../../services/api'
import { close, dialog, openSource, resolve, transcript, type Dialog, type Work } from './work'
import { draft, emptyNote, noteMarkdown, reference, summary, type Handoff, type Run } from './model'
import { handoffPreview } from './HandoffPreview'

type Mode = 'preview' | 'summary' | 'markdown'
/** A text that is not saved yet. */
type Edit = {
  original?: Handoff
  body: string
  before: Mode
  /** It is a new one, written from the conversation up to this place. */
  fresh?: { sequence: number; reading?: boolean; unreadable?: boolean }
}

/**
 * One handoff: to read, to change, or to write anew from the conversation of its session. All of it
 * happens in this one dialog.
 */
export function HandoffReview({
  w,
  h,
  d,
  path,
  status,
  loading,
  from,
  back,
  choose,
  useLabel,
  tabs,
  links,
  hint,
  acts,
  remove,
  children,
}: {
  w: Work
  /** A session without one shows what it would be for. */
  h?: Handoff
  d: Dialog
  path?: string
  status: ReactNode
  loading?: boolean
  /** The session whose conversation a new text comes from. */
  from?: Run
  back?: () => void
  choose?: (h: Handoff) => void
  useLabel?: string
  /** The other handoffs that can be read here. */
  tabs?: ReactNode
  /** What the session belongs to, behind its name. */
  links?: ReactNode
  hint?: string
  /** What can be done with the session, instead of the way to all handoffs. */
  acts?: ReactNode
  /** Takes it away from the run that it was added to. */
  remove?: () => void
  children?: ReactNode
}) {
  const { ctx, notes, sources } = w
  const { t, fmt } = useI18n()
  const [mode, show] = useState<Mode>(d.raw ? 'markdown' : 'preview')
  const [edit, change] = useState<Edit>()
  const field = useRef<HTMLTextAreaElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const positions = useRef(new Map<string, number>())
  // Counts what is read from the conversation. Whoever leaves does not wait for it.
  const turn = useRef(0)
  const note = h ?? (from && emptyNote(from))
  const spot = (note?.name ?? '') + mode
  const source = note && resolve(sources, note.run)
  const body = edit?.body ?? h?.body ?? ''
  const saved = !!h && !!notes.get(h.name)
  const raw = h && !edit && !notes.pending.has(h.name) ? h.raw : undefined
  const copy = mode === 'markdown' ? t('tasks.copyMarkdown') : t('tasks.copySummary')
  const preview = useMemo(() => (mode === 'preview' ? handoffPreview(body) : undefined), [mode, body])
  const markdown = useMemo(() => {
    if (mode !== 'markdown' || !note) return
    return raw ?? noteMarkdown({ ...note, body })
  }, [mode, h, body, raw])
  const fresh = edit?.fresh
  const conflict = !!edit && (edit.original?.saved !== h?.saved || edit.original?.body !== h?.body)
  const blocked = !body.trim() || conflict || !!fresh?.reading
  const writing = !!edit && mode === 'summary'
  const empty = !body && !writing
  useLayoutEffect(() => {
    if (writing) field.current?.focus()
    else if (area.current) area.current.scrollTop = positions.current.get(spot) ?? 0
  }, [writing, spot])
  // The button that was used is gone by now, so the keyboard goes on in the text.
  useEffect(() => {
    if (document.activeElement === document.body) area.current?.focus({ preventScroll: true })
  }, [!edit, fresh?.reading])
  useEffect(
    () => () => {
      turn.current++
    },
    [],
  )
  async function generate() {
    if (!from) return
    const now = ++turn.current
    const start: Edit = { original: h, body: h?.body ?? '', before: mode }
    change({ ...start, fresh: { sequence: 0, reading: true } })
    const rows = await transcript(from, 0, () => turn.current !== now).catch(() => [])
    if (turn.current !== now) return
    const text = draft(demo ? localizeSample(rows, t) : rows)
    positions.current.clear()
    change({
      ...start,
      body: text || start.body,
      fresh: { sequence: summary(rows)?.sequence ?? 0, unreadable: !text },
    })
    show(text ? 'preview' : 'summary')
  }
  function cancel() {
    if (!edit) return
    turn.current++
    change(undefined)
    show(edit.before)
  }
  function save() {
    if (!edit || !note || blocked) return
    const { tasks, sequence } = note
    notes.put(
      {
        ...note,
        ...(fresh && from && { run: reference(from), sequence: Math.max(fresh.sequence, sequence) }),
        tasks: path && !tasks.includes(path) ? [...tasks, path] : tasks,
        body: body.trim(),
        saved: Date.now(),
      },
      true,
    )
    change(undefined)
    show('preview')
  }
  if (!note) return null
  const title = source?.title || note.run.title
  const problem = conflict
    ? t('tasks.summaryChanged')
    : fresh?.unreadable && t('tasks.noReadableConversationWriteA')
  const told = fresh ? !fresh.reading && t('tasks.checkTheSummaryForPrivate') : !edit && hint
  return (
    <Modal
      title={t('tasks.handoff')}
      close={edit ? cancel : (back ?? close)}
      name="ftModal ftReview"
      instead
    >
      {status}
      {tabs && (
        <div className="ftLibraryKinds" role="group" aria-label={t('tasks.handoffs')} inert={!!edit}>
          {tabs}
        </div>
      )}
      <div className="ftReviewSource">
        {choose ? (
          <strong className="cut">{title}</strong>
        ) : (
          <button
            className="ftText"
            disabled={!source || !!edit}
            onClick={() => openSource(ctx, source)}
          >
            <span className="cut">{title}</span>
            {source && <ArrowUpRight />}
          </button>
        )}
        <small>
          <ClientLogo c={note.run.client} />
        </small>
        {h ? (
          <>
            <small className="cut" title={saved ? h.name : undefined}>
              {saved ? h.name : t('tasks.latestCompact')}
            </small>
            <small>{fmt.time(h.saved)}</small>
          </>
        ) : (
          <small>
            {t(loading ? 'common.reading' : note.name ? 'tasks.noHandoffYet' : 'tasks.waitingForId')}
          </small>
        )}
        {links && (
          <div className="ftReviewTasks" inert={!!edit}>
            {links}
          </div>
        )}
      </div>
      {!empty && (
        <div className="ftReviewTools">
          <div className="ftTabs" role="group" aria-label={t('tasks.handoff')}>
            <button aria-pressed={mode === 'preview'} onClick={() => show('preview')}>
              <Eye /> {t('preview.rendered')}
            </button>
            <button aria-pressed={mode === 'summary'} onClick={() => show('summary')}>
              {edit ? <Pencil /> : <FileText />} {t('tasks.summary')}
            </button>
            <button aria-pressed={mode === 'markdown'} onClick={() => show('markdown')}>
              <FileCode /> {t('tasks.markdown')}
            </button>
          </div>
          <div className="ftActions">
            {preview && preview.headings.length > 1 && (
              <select
                aria-label={t('tasks.jumpToSection')}
                value=""
                onChange={(e) => {
                  const heading = area.current?.querySelector<HTMLElement>(
                    '[data-section="' + e.target.value + '"]',
                  )
                  heading?.focus({ preventScroll: true })
                  heading?.scrollIntoView({ block: 'start' })
                }}
              >
                <option disabled value="">
                  {t('tasks.jumpToSection')}
                </option>
                {preview.headings.map((heading, i) => (
                  <option key={i} value={i}>
                    {heading}
                  </option>
                ))}
              </select>
            )}
            {!edit && !choose && (
              <button
                className="btn small"
                onClick={() => {
                  change({ original: h, body, before: mode })
                  show('summary')
                }}
              >
                <Pencil /> {t('tasks.edit')}
              </button>
            )}
            <button
              className="btn small ftReviewCopy"
              aria-label={copy}
              data-tip={copy}
              onClick={() => ctx.copy(markdown ?? body)}
            >
              <Copy /> <span>{copy}</span>
            </button>
          </div>
        </div>
      )}
      {problem ? <p role="alert">{problem}</p> : told && <p>{told}</p>}
      {edit && (
        <textarea
          hidden={!writing}
          ref={field}
          aria-label={t('tasks.handoffSummary')}
          placeholder={t('tasks.whatShouldTheNextSession')}
          readOnly={fresh?.reading}
          value={edit.body}
          onChange={(e) => change({ ...edit, body: e.target.value })}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
              e.preventDefault()
              save()
            }
          }}
        />
      )}
      {!writing && (
        <div
          className="ftReadArea"
          ref={area}
          key={spot}
          tabIndex={0}
          data-empty={empty || undefined}
          aria-busy={loading || !!fresh?.reading}
          onScroll={(e) => {
            positions.current.set(spot, e.currentTarget.scrollTop)
          }}
        >
          {empty ? (
            !loading && (
              <>
                <ArrowRightLeft />
                <p>
                  {t(
                    fresh?.reading
                      ? 'tasks.readingConversation'
                      : note.name
                        ? 'tasks.whatAHandoffIs'
                        : 'tasks.theClientHasnTReported',
                  )}
                </p>
              </>
            )
          ) : preview ? (
            <article className="ftProse">{preview.content}</article>
          ) : (
            <pre className="ftRaw">{markdown ?? body}</pre>
          )}
          {!edit && !choose && children && <div className="ftReviewLinks">{children}</div>}
        </div>
      )}
      <div className="formEnd">
        {edit ? (
          <>
            <button className="btn" onClick={cancel}>
              {t('common.cancel')}
            </button>
            <button className="btn primary" disabled={blocked} onClick={save}>
              <Check /> {t(fresh ? 'tasks.saveHandoff' : 'common.save')}
            </button>
          </>
        ) : (
          <>
            {acts ? (
              <div className="ftReviewActs">{acts}</div>
            ) : (
              <button className="btn" onClick={back ?? (() => dialog({ ...d, view: 'library' }))}>
                {t('tasks.allHandoffs')}
              </button>
            )}
            <div className="ftActions">
              {h && from && (
                <button className="btn" onClick={() => void generate()}>
                  <RefreshCw /> {t('tasks.regenerate')}
                </button>
              )}
              {remove && (
                <button className="btn" onClick={remove}>
                  <Link2Off /> {t('tasks.removeFromRun')}
                </button>
              )}
              {h && choose && (
                <button className="btn primary" onClick={() => choose(h)}>
                  <Check /> {useLabel}
                </button>
              )}
              {h && !choose && (
                <button className="btn primary" onClick={() => dialog({ ...d, view: 'launch' })}>
                  <Forward /> {t('tasks.handOff')}
                </button>
              )}
              {!h && !loading && (
                <button
                  className="btn primary"
                  disabled={!note.name || !notes.loaded}
                  onClick={() => void generate()}
                >
                  <FilePlus2 /> {t('tasks.generateHandoff')}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
