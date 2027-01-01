import type { AgentTerminal, Result } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { CodeXml, ExternalLink, Eye, FolderOpen, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { Choices } from '../../components/Choices'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { want } from '../../lib/wanted'
import { preview } from '../../services/api'
import { projectLink } from '../files/link'
import { CodeView } from './CodeView'
import { Composer } from './Composer'
import { canPreview, fileSize, icons, nameOf, type Device } from './model'
import { ModelBar } from './ModelBar'
import { Stage } from './Stage'
import { Toolbar, type Beside, type Others } from './Toolbar'
import { useModel } from './useModel'
import { useReview } from './useReview'

export type Look = {
  ctx: Ctx
  /** The sessions of this agent that run now. */
  sessions: AgentTerminal[]
  /** The way to the other results. */
  others?: Others
  actions?: ReactNode
  /** It stands beside the session that gets the requests. */
  beside?: Beside
}

/**
 * One file as it looks right now. A page can also be tried at other sizes, and a 3D file be looked at
 * from all sides. The user can point at both.
 */
export function Viewer({
  ctx,
  sessions,
  others,
  actions,
  beside,
  x: latest,
  watch,
  hold,
  previewDevice,
  line,
  previewHash,
  inline,
  hasSourceControl,
}: Look & {
  x: Result
  watch?: boolean
  hold?: boolean
  previewDevice?: Device
  /** The line of a code file to start with. */
  line?: number
  previewHash?: string
  hasSourceControl?: boolean
  /** The surrounding panel already has its own header and controls. */
  inline?: boolean
}) {
  const { t, fmt, locale } = useI18n()
  const { a, fail } = ctx
  const frame = useRef<HTMLIFrameElement>(null)
  const [shown, show] = useState<{ url: string; page?: string }>(),
    [problem, setProblem] = useState<Text>(),
    [round, again] = useState(0),
    [device, turn] = useState<Device>('desktop')
  const [opened, setOpened] = useState(latest)
  const [changes, setChanges] = useState(0)
  const [comparing, compare] = useState(false)
  const [tile, setTile] = useState<string>()
  const [startTile, setStartTile] = useState<string>()
  const x = watch ? opened : latest
  const hash = startTile ? '#picture=' + encodeURIComponent(startTile) : previewHash
  function loadLatest() {
    setOpened(latest)
    setStartTile(tile)
    setChanges(0)
    compare(false)
    again((n) => n + 1)
  }
  useEffect(() => {
    if (!watch || !shown || shown.page !== undefined) return
    const origin = new URL(shown.url).origin
    function hear(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow || event.origin !== origin) return
      const message = event.data?.fledgent
      if (message?.resultChanged === true) setChanges((n) => n + 1)
      if (
        x.kind === 'pictures' &&
        (typeof message?.galleryFile === 'string' || message?.galleryFile === null)
      ) {
        setTile(message.galleryFile ?? undefined)
        setChanges(0)
        compare(false)
      }
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [watch, shown, x.kind])
  const svg = x.kind === 'picture' && /\.svg$/i.test(x.path) && !inline && !hasSourceControl
  const [source, showSource] = useState(!!line)
  const page = x.kind === 'page',
    code = x.kind === 'code' || (svg && source),
    visible = canPreview(x),
    solid = x.kind === 'model' && visible,
    talks = page || solid
  // Rendered project files report exact loaded dependencies. Use list revisions for other viewers.
  const useListStamp =
    code ||
    !visible ||
    !!x.generated ||
    ['pdf', 'pictures'].includes(x.kind) ||
    shown?.page !== undefined
  const changed =
    watch &&
    (changes > 0 ||
      (useListStamp &&
        !tile &&
        (latest.at !== opened.at || latest.size !== opened.size || latest.count !== opened.count)))
  const review = useReview(frame, talks && !inline ? shown?.url : undefined)
  const model = useModel(frame, solid ? shown?.url : undefined)
  useEffect(() => {
    if (!visible) return
    let left = false
    preview.open(a.id, x.path, locale, x.generated).then(
      (next) => !left && (show(next), setProblem(undefined)),
      (e) => !left && setProblem(toText(e)),
    )
    return () => {
      left = true
    }
  }, [a.id, x.path, x.generated, round, visible, locale])
  useEffect(() => {
    const markdown = x.kind === 'text' && /\.(md|markdown)$/i.test(x.path)
    if (!markdown || !shown?.url || shown.page !== undefined) return
    const origin = new URL(shown.url).origin
    function follow(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow || event.origin !== origin) return
      const file = projectLink(origin, event.data?.fledgent?.file)
      if (!file) return
      ctx.go('files')
      want('file', { project: a.id, ...file })
    }
    window.addEventListener('message', follow)
    return () => window.removeEventListener('message', follow)
  }, [shown, x.kind, x.path, a.id, ctx.go])
  const act = (where: 'browser' | 'folder' | 'program') =>
    void preview.show(a.id, x.path, where, locale, x.generated).catch(fail)
  const Icon = icons[x.kind],
    name = nameOf(x, t)
  const body = code ? (
    <CodeView key={round} agent={a.id} path={x.path} at={x.at} line={line} />
  ) : problem ? (
    <div className="pvEmpty">
      <Notice kind="warn">{translateText(problem, t)}</Notice>
    </div>
  ) : visible ? (
    <Stage
      key={round}
      ref={frame}
      hold={watch || hold}
      shown={shown && hash ? { ...shown, url: shown.url + hash } : shown}
      title={name}
      device={page ? (previewDevice ?? device) : undefined}
      // The PDF page of a browser does not work inside a sandbox.
      open={x.kind === 'pdf'}
      picking={review.picking}
    >
      {model.facts && <ModelBar facts={model.facts} look={model.look} />}
    </Stage>
  ) : (
    <div className="pvEmpty pvFile">
      <Icon />
      <h2>{name}</h2>
      <p>
        {fileSize(fmt, x.size)} · {t('preview.otherProgram')}
      </p>
      <span className="flex">
        <button className="btn" onClick={() => act('folder')}>
          <FolderOpen />
          {t('preview.folder')}
        </button>
        {(x.external || (x.external === undefined && !beside && !x.path.endsWith('.zip'))) && (
          <button className="btn primary" onClick={() => act('program')}>
            <ExternalLink />
            {t('preview.program')}
          </button>
        )}
      </span>
    </div>
  )
  if (inline) return body
  return (
    <section className={watch ? 'pvView pvWatching' : 'pvView'} aria-label={name}>
      <Toolbar
        icon={Icon}
        title={name}
        about={x.path}
        others={others}
        actions={
          <>
            {actions}
            {svg && (
              <Choices
                label={t('terminals.view')}
                chosen={source}
                choose={showSource}
                items={[
                  { id: false, icon: Eye, tip: t('preview.rendered'), disabled: changed },
                  { id: true, icon: CodeXml, tip: t('preview.source'), disabled: changed },
                ]}
              />
            )}
          </>
        }
        beside={beside}
        device={page ? device : undefined}
        turn={turn}
        reload={visible ? loadLatest : undefined}
        browser={visible && (!x.external || page) ? () => act('browser') : undefined}
        program={x.external ? () => act('program') : undefined}
        folder={() => act('folder')}
      />
      {changed && (
        <div className="pvChange">
          <span role="status">
            <TriangleAlert size={16} />
            {t('preview.changedResult')}
          </span>
          <button className="btn small" aria-expanded={comparing} onClick={() => compare(!comparing)}>
            {t(comparing ? 'preview.closeComparison' : 'preview.compareVersions')}
          </button>
          <button className="btn small" onClick={loadLatest}>
            {t('preview.showLatest')}
          </button>
        </div>
      )}
      {watch ? (
        <div className="pvVersions" data-compare={comparing}>
          <div className="pvVersion">
            {comparing && <strong>{t('preview.openedVersion')}</strong>}
            {body}
          </div>
          {comparing && (
            <div className="pvVersion">
              <strong>{t('preview.latestVersion')}</strong>
              <Viewer
                key={
                  useListStamp && !tile
                    ? [changes, latest.at, latest.size, latest.count].join('/')
                    : changes
                }
                inline
                hold
                previewDevice={device}
                ctx={ctx}
                sessions={[]}
                x={code ? { ...latest, kind: 'code' } : latest}
                line={line}
                previewHash={tile ? '#picture=' + encodeURIComponent(tile) : previewHash}
              />
            </div>
          )}
        </div>
      ) : (
        body
      )}
      {/* Beside its terminal, only pointing at a place needs more than the terminal. */}
      {(!beside || (talks && !!sessions.length)) && (
        <Composer
          ctx={ctx}
          sessions={sessions}
          what={'`' + (x.path || '.') + '`'}
          review={talks ? review : undefined}
          device={page ? device : undefined}
          beside={!!beside}
        />
      )}
    </section>
  )
}
