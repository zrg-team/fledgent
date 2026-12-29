import { maxMemoryFile, type Client, type MemoryFull, type MemoryStart } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { Check, FileText, ListTree } from 'lucide-react'
import { useId, useState } from 'react'
import type { AppCtx } from '../../app/context'
import { CopyLine } from '../../components/CopyLine'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { lastPart } from '../../lib/paths'

type Draft = { text: string; seen: string }
/** They stay until they are saved, also when the panel closes. */
const drafts = new Map<string, Draft>()

/** A file that is shown and changed as a whole: instructions for all projects, or the list of notes. */
export function FileDetails({
  ctx,
  id,
  full,
  readers,
}: {
  ctx: AppCtx
  id: string
  full: MemoryFull
  /** Those who read it at the start of a session. */
  readers: readonly Client[]
}) {
  const { t, fmt } = useI18n()
  const field = useId()
  const [draft, setDraft] = useState(drafts.get(id)),
    [busy, setBusy] = useState(false),
    [problem, setProblem] = useState<Text>('')
  // Only the first part of a list of notes is read.
  const { start } = full
  const file = full.file ?? '',
    text = draft?.text ?? full.text,
    changed = text !== full.text
  function edit(next?: Draft) {
    if (next) drafts.set(id, next)
    else drafts.delete(id)
    setDraft(next)
  }
  async function save() {
    setBusy(true)
    setProblem('')
    try {
      await ctx.remember({
        op: 'memorySave',
        ...{ item: id, seen: draft?.seen ?? full.seen, place: 'all', kind: 'project' },
        ...{ text, clients: [] },
      })
      edit()
    } catch (e) {
      setProblem(toText(e))
      // The next try is about the version that is there now.
      if (draft) edit({ ...draft, seen: full.seen })
    }
    setBusy(false)
  }
  return (
    <>
      <DetailsTitle
        mark={<span className="tile">{start ? <ListTree /> : <FileText />}</span>}
        kind={
          start
            ? t('memory.listAbout', { client: names[start.client] })
            : t('memory.fileRead', { clients: readers.map((c) => names[c]).join(', ') })
        }
      >
        {start ? t('memory.list') : lastPart(file)}
      </DetailsTitle>
      <CopyLine text={file} copy={ctx.copy} />
      {start && <StartUse start={start} />}
      <form
        className="ownGuide memWhole"
        onSubmit={(e) => {
          e.preventDefault()
          if (changed && !busy) void save()
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return
          e.preventDefault()
          if (changed && !busy) void save()
        }}
      >
        <label htmlFor={field}>{t(start ? 'memory.textField' : 'memory.files')}</label>
        <textarea
          id={field}
          rows={start ? 18 : 14}
          maxLength={maxMemoryFile}
          value={text}
          placeholder={t('memory.fileHint')}
          spellCheck={false}
          onChange={(e) => edit({ text: e.target.value, seen: draft?.seen ?? full.seen })}
        />
        {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
        <div className="memSave">
          <small>
            {t('memory.chars', { count: fmt.number(text.length), max: fmt.number(maxMemoryFile) })}
          </small>
          {changed && (
            <button type="button" className="btn ghost" disabled={busy} onClick={() => edit()}>
              {t('common.cancel')}
            </button>
          )}
          <button className="btn primary" disabled={!changed || busy}>
            <Check />
            {t('common.save')}
          </button>
        </div>
      </form>
    </>
  )
}

/** How much of the list a session reads, as a bar. */
function StartUse({ start: s }: { start: MemoryStart }) {
  const { t, fmt } = useI18n()
  // Whichever ends first is what counts.
  const part = Math.max(s.lines / s.maxLines, s.bytes / s.maxBytes)
  return (
    <div className="memUse" data-full={part > 1 || undefined}>
      <span className="memFill">
        <i style={{ width: Math.min(100, part * 100) + '%' }} />
      </span>
      <small>
        {t('memory.startUse', { lines: fmt.number(s.lines), max: fmt.number(s.maxLines) })}
        {' · '}
        {fmt.kilobytes(s.bytes)} / {fmt.kilobytes(s.maxBytes)}
      </small>
      {part > 1 && <small>{t('memory.startFull', { client: names[s.client] })}</small>}
    </div>
  )
}
