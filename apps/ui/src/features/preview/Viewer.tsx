import type { AgentTerminal, Result } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { ExternalLink, FolderOpen } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Ctx } from '../../app/context'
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
  x,
  line,
  previewHash,
  inline,
}: Look & {
  x: Result
  /** The line of a code file to start with. */
  line?: number
  previewHash?: string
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
  const page = x.kind === 'page',
    code = x.kind === 'code',
    visible = canPreview(x),
    solid = x.kind === 'model' && visible,
    talks = page || solid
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
    <CodeView agent={a.id} path={x.path} at={x.at} line={line} />
  ) : problem ? (
    <div className="pvEmpty">
      <Notice kind="warn">{translateText(problem, t)}</Notice>
    </div>
  ) : visible ? (
    <Stage
      key={round}
      ref={frame}
      shown={shown && previewHash ? { ...shown, url: shown.url + previewHash } : shown}
      title={name}
      device={page ? device : undefined}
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
    <section className="pvView" aria-label={name}>
      <Toolbar
        icon={Icon}
        title={name}
        about={x.path}
        others={others}
        actions={actions}
        beside={beside}
        device={page ? device : undefined}
        turn={turn}
        reload={visible ? () => again(round + 1) : undefined}
        browser={visible && (!x.external || page) ? () => act('browser') : undefined}
        program={x.external ? () => act('program') : undefined}
        folder={() => act('folder')}
      />
      {body}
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
