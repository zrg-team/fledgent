import type { LiveChanged, LiveFile, LiveOf, PatchLine } from '@fledgent/contracts'
import { translateText, toText, type Text } from '@fledgent/i18n'
import { ArrowLeft, ChevronDown, ChevronUp, ExternalLink, FolderOpen, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Choices, type ChoiceItem } from '../../../components/Choices'
import { useI18n } from '../../../i18n/I18nProvider'
import { useShared } from '../../../lib/useSteady'
import { preview, running } from '../../../services/api'
import { Large } from '../../files/Large'
import { useRows } from '../../files/useRows'
import { NumberedCode } from '../../preview/CodeView'
import { canPreview, fileSize } from '../../preview/model'
import { Viewer } from '../../preview/Viewer'
import { Count } from '../Count'
import type { DetailsProps } from '../Details'
import { fileOf, fileSummary, folderOf, orderedFiles } from '../files'
import type { Session } from '../model'
import { nameIn } from '../signs'
import { fileList } from '../useWork'

type View = 'changes' | 'source' | 'preview'
type Found = Partial<LiveChanged> & { problem?: Text }

/** The session's changes, the current source and a preview when available. */
export function FilePane({
  ctx,
  sessions,
  s,
  file,
  open,
}: DetailsProps & { s: Session; file: LiveFile }) {
  const { t } = useI18n()
  const asked = useShared(fileList(s, sessions, file.path))
  return (
    <FileChange
      ctx={ctx}
      asked={asked}
      files={s.files}
      file={file}
      other={file.also ? nameIn(sessions, file.also, t) : undefined}
      back={() => open({ pane: 'files', session: s.id })}
      go={(path) => open({ pane: 'file', session: s.id, path })}
    />
  )
}

/** Both the Running map and session results use the same file order and diff reader. */
export function FileChange({
  ctx,
  asked,
  files,
  file,
  other,
  back,
  go,
}: {
  ctx: DetailsProps['ctx']
  /** The selected session first, then others whose edits need to be separated from its own. */
  asked: LiveOf[]
  files: LiveFile[]
  file: LiveFile
  other?: string
  back: () => void
  go: (path: string) => void
}) {
  const { t, locale, fmt } = useI18n()
  const [chosen, show] = useState<View>()
  const [found, set] = useState<Found>({})
  const { id } = ctx.a
  useEffect(() => {
    let left = false
    if (!asked.length) return
    running.file(id, asked, file.path).then(
      (x) => !left && set(x),
      (e) => !left && set({ problem: toText(e) }),
    )
    return () => {
      left = true
    }
  }, [id, asked, file])
  // In the order of the list, so that people can read one after the other.
  const order = useMemo(() => orderedFiles(files), [files])
  const { title } = useMemo(() => fileSummary(files, t), [files, t])
  const at = order.findIndex((f) => f.path === file.path)
  const text = found.file
  const current = file.how === 'gone' ? undefined : found.project
  const source = current?.source
  const whole = text?.text ?? (source && 'text' in source ? source.text : undefined)
  const modes: ChoiceItem<View>[] = []
  if (text?.patch?.length) modes.push({ id: 'changes', name: t('running.changes') })
  if (source || (whole && (!text?.patch?.length || file.how === 'changed')))
    modes.push({ id: 'source', name: t(modes.length ? 'running.wholeFile' : 'preview.source') })
  // HTML can run scripts. Show it only when the user switches from the source or diff.
  if (current && canPreview(current) && (current.kind !== 'page' || modes.length > 0))
    modes.push({ id: 'preview', name: t('preview.rendered') })
  const view = modes.find((m) => m.id === chosen)?.id ?? modes[0]?.id
  const act = (where: 'program' | 'folder') =>
    void preview.show(id, file.path, where, locale).catch(ctx.fail)
  const amount =
    file.more !== null && file.less !== null ? (
      <Count {...file} />
    ) : (
      current && fileSize(fmt, current.size)
    )
  const note = found.problem
    ? translateText(found.problem, t)
    : text === null && !view
      ? t(file.made ? 'running.madeBody' : 'running.noPreview')
      : text && !view
        ? t('running.noChange')
        : undefined
  return (
    <>
      <header className="rnHead">
        <div className="rnFileBar">
          <button className="rnBack" onClick={back}>
            <ArrowLeft />
            <span className="cut">{title}</span>
          </button>
          {current && (
            <button
              className="iconBtn small"
              data-tip={t('preview.folder')}
              aria-label={t('preview.folder')}
              onClick={() => act('folder')}
            >
              <FolderOpen />
            </button>
          )}
          <button
            className="iconBtn small"
            data-tip={t('running.fileBefore')}
            aria-label={t('running.fileBefore')}
            disabled={at <= 0}
            onClick={() => go(order[at - 1]!.path)}
          >
            <ChevronUp />
          </button>
          <button
            className="iconBtn small"
            data-tip={t('running.fileAfter')}
            aria-label={t('running.fileAfter')}
            disabled={at === order.length - 1}
            onClick={() => go(order[at + 1]!.path)}
          >
            <ChevronDown />
          </button>
        </div>
        <div className="rnFileName">
          <div>
            <h2 className="cut" title={fileOf(file.path)}>
              {fileOf(file.path)}
            </h2>
            <small>
              <span className="cut" title={folderOf(file.path)}>
                {folderOf(file.path) || './'}
              </span>
              <span>· {t(`running.how_${file.how}`)}</span>
              {amount && <span>· {amount}</span>}
            </small>
          </div>
          {current?.external && (
            <button
              className="btn small"
              data-tip={t('preview.defaultApp')}
              aria-label={t('preview.defaultApp')}
              onClick={() => act('program')}
            >
              <ExternalLink />
              {t('preview.program')}
            </button>
          )}
        </div>
        {file.also && (
          <p className="rnSign">
            <TriangleAlert />
            {t('running.sign_clashWhy', { other: other ?? t('running.anotherSession') })}
          </p>
        )}
        {modes.length > 1 && (
          <Choices name="wide" label={file.path} chosen={view} choose={show} items={modes} />
        )}
        {text && ((view === 'changes' && text.sinceCommit) || (view === 'source' && !text.patch)) && (
          <small>{t(text.sinceCommit ? 'running.sinceCommit' : 'running.onlyFile')}</small>
        )}
      </header>
      {note ? (
        <p className="rnNoText">{note}</p>
      ) : view === 'changes' && text?.patch ? (
        <Diff key={file.path} path={file.path} patch={text.patch} />
      ) : view === 'source' && current && source && 'paged' in source ? (
        <Large key={current.stamp} id={id} file={current} />
      ) : view === 'source' && whole !== undefined ? (
        <NumberedCode path={file.path} text={whole} />
      ) : (
        view === 'preview' &&
        current && <Viewer key={current.stamp} ctx={ctx} x={current} sessions={[]} inline />
      )}
    </>
  )
}

/** Keep the whole patch scrollable while mounting only the rows near the viewport. */
function Diff({ path, patch }: { path: string; patch: PatchLine[] }) {
  const { ref, rows, pixels, onScroll } = useRows(patch.length, 20)
  return (
    <div className="rnDiff" ref={ref} tabIndex={0} role="region" aria-label={path} onScroll={onScroll}>
      <div style={{ height: pixels }}>
        {rows.map(({ index, top }) => {
          const [n, line] = patch[index]!
          return (
            <div key={index} style={{ top }} data-sign={line[0]}>
              <span aria-hidden>{n}</span>
              <code>
                <i>{line[0]}</i>
                {line.slice(1) || ' '}
              </code>
            </div>
          )
        })}
      </div>
    </div>
  )
}
