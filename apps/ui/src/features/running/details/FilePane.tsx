import type { LiveChange, LiveFile, PatchLine } from '@fledgent/contracts'
import { translateText, toText, type Text } from '@fledgent/i18n'
import { ArrowLeft, ChevronDown, ChevronUp, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Choices } from '../../../components/Choices'
import { Code } from '../../../components/Code'
import { useI18n } from '../../../i18n/I18nProvider'
import { running } from '../../../services/api'
import { Count } from '../Count'
import type { DetailsProps } from '../Details'
import { fileOf, folderOf, groupsOf, ownOf } from '../files'
import type { Session } from '../model'
import { nameIn } from '../signs'
import { ofSession } from '../useWork'

/** A change with more lines than this is a list that nobody reads, and it would make the page slow. */
const most = 2000

/** One file to read: what the session has changed in it, or all of it. */
export function FilePane({
  ctx,
  sessions,
  s,
  file,
  open,
}: DetailsProps & { s: Session; file: LiveFile }) {
  const { t } = useI18n()
  const [whole, show] = useState(false)
  const [found, set] = useState<{ file?: LiveChange | null; problem?: Text }>({})
  const { id } = ctx.a
  // The edits of the others tell which ones are those of this session.
  const asked = JSON.stringify([s, ...sessions.filter((x) => x !== s && !x.ended)].flatMap(ofSession))
  useEffect(() => {
    let left = false
    running.file(id, JSON.parse(asked), file.path).then(
      (x) => !left && set(x),
      (e) => !left && set({ problem: toText(e) }),
    )
    return () => {
      left = true
    }
  }, [id, asked, file.path, file.at])
  // In the order of the list, so that people can read one after the other.
  const order = groupsOf(s.files).flatMap((g) => g.list)
  const at = order.findIndex((f) => f.path === file.path)
  const go = (f?: LiveFile) => f && open({ pane: 'file', session: s.id, path: f.path })
  const text = found.file
  const note = found.problem
    ? translateText(found.problem, t)
    : text === null
      ? t(file.made ? 'running.madeBody' : 'running.noTextFile')
      : text && !text.patch && !text.text
        ? t('running.noChange')
        : undefined
  const both = !!text?.patch && !!text.text && file.how === 'changed'
  return (
    <>
      <header className="rnHead">
        <div className="rnFileBar">
          <button className="rnBack" onClick={() => open({ pane: 'files', session: s.id })}>
            <ArrowLeft />
            <span className="cut">{t('running.files', { count: ownOf(s.files).length })}</span>
          </button>
          <button
            className="iconBtn small"
            data-tip={t('running.fileBefore')}
            aria-label={t('running.fileBefore')}
            disabled={at <= 0}
            onClick={() => go(order[at - 1])}
          >
            <ChevronUp />
          </button>
          <button
            className="iconBtn small"
            data-tip={t('running.fileAfter')}
            aria-label={t('running.fileAfter')}
            disabled={at === order.length - 1}
            onClick={() => go(order[at + 1])}
          >
            <ChevronDown />
          </button>
        </div>
        <div className="rnFileName">
          <h2>{fileOf(file.path)}</h2>
          <small>
            {folderOf(file.path) || './'} · {t(`running.how_${file.how}`)} · <Count {...file} />
          </small>
        </div>
        {file.also && (
          <p className="rnSign">
            <TriangleAlert />
            {t('running.sign_clashWhy', { other: nameIn(sessions, file.also, t) })}
          </p>
        )}
        {both && (
          <Choices
            name="wide"
            label={file.path}
            chosen={whole}
            choose={show}
            items={[
              { id: false, name: t('running.changes') },
              { id: true, name: t('running.wholeFile') },
            ]}
          />
        )}
        {text && !whole && (text.sinceCommit || !text.patch) && !note && (
          <small>{t(text.sinceCommit ? 'running.sinceCommit' : 'running.onlyFile')}</small>
        )}
      </header>
      {note ? (
        <p className="rnNoText">{note}</p>
      ) : text && (whole || !text.patch) ? (
        <Whole path={file.path} text={text.text.trimEnd()} />
      ) : (
        text?.patch && <Diff key={file.path} path={file.path} patch={text.patch} />
      )}
    </>
  )
}

function Whole({ path, text }: { path: string; text: string }) {
  const lines = text.split('\n').length
  return (
    <div className="pvCode" tabIndex={0} role="region" aria-label={path}>
      <div>
        <pre aria-hidden="true">{Array.from({ length: lines }, (_, i) => i + 1).join('\n')}</pre>
        <Code text={text} lang={fileOf(path).split('.').at(-1)!} />
      </div>
    </div>
  )
}
function Diff({ path, patch }: { path: string; patch: PatchLine[] }) {
  const { t } = useI18n()
  const [all, show] = useState(false)
  const lines = all ? patch : patch.slice(0, most)
  return (
    <div className="rnDiff" tabIndex={0} role="region" aria-label={path}>
      <div>
        {lines.map(([n, line], i) => (
          <div key={i} data-sign={line[0]}>
            <span>{n}</span>
            <code>
              <i>{line[0]}</i>
              {line.slice(1) || ' '}
            </code>
          </div>
        ))}
        {lines.length < patch.length && (
          <button className="link" onClick={() => show(true)}>
            {t('running.moreLines', { count: patch.length - lines.length })}
          </button>
        )}
      </div>
    </div>
  )
}
