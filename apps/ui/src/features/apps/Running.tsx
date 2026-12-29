import { partKey, type App } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { ArrowRight, Check, LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { Meter } from '../../components/Meter'
import { Notice } from '../../components/Notice'
import { ShelfMark, type MarkTone } from '../../components/shelf/ShelfMark'
import { useI18n } from '../../i18n/I18nProvider'
import { isProblem, repair, standing } from './model'
import { PartList, type ShownPart } from './PartList'
import { Request } from './Request'
import type { Choice } from './useChoice'
import type { Run } from './useSetUp'

/** The panel while an app is being set up, and what comes after it: the first request. */
export function Running({
  ctx,
  app,
  choice,
  run,
  task,
  write,
  openAgent,
  another,
}: {
  ctx: Ctx
  app: App
  choice: Choice
  run: Run
  task: string
  write: (task: string) => void
  openAgent: (id: string) => void
  /** Back to the form. */
  another: () => void
}) {
  const { t } = useI18n()
  const { name, parts, done } = run
  const a = ctx.db.agents.find((x) => x.id === run.id),
    use = a?.policy.apps?.find((u) => u.id === app.id)
  const ready = done && !!a && !!use
  if (done && !ready)
    return (
      <div className="setUp">
        <Head tone="warn" mark={<TriangleAlert />}>
          {name}
        </Head>
        <Notice kind="warn">{translateText(run.problem, t) || t('errors.dataChanged')}</Notice>
        <button className="btn" onClick={another}>
          {t('apps.tryAgain')}
        </button>
      </div>
    )
  if (!ready) {
    const of = (kind: 'skill' | 'tool' | 'profile', id: string): ShownPart => ({
      kind,
      id,
      state: parts[partKey(kind, id)] ?? 'waiting',
    })
    const rows: ShownPart[] = [
      ...(run.fresh
        ? [{ kind: 'folder', id: '', state: run.id ? 'done' : 'doing' } satisfies ShownPart]
        : []),
      ...choice.skills.map((s) => of('skill', s.id)),
      ...choice.tools.map((id) => of('tool', id)),
      { kind: 'brief', id: '', state: 'waiting' },
      of('profile', run.client),
    ]
    const over = rows.filter((r) => r.state !== 'waiting' && r.state !== 'doing').length
    return (
      <div className="setUp" aria-live="polite">
        <Head mark={<LoaderCircle className="turning" />}>{t('apps.settingUp', { name })}</Head>
        <Meter value={over / rows.length} />
        <PartList rows={rows} />
        <small>{t('apps.keepsGoing')}</small>
      </div>
    )
  }
  const problems = standing(a, use, app).filter(isProblem)
  const again = ctx.doing === 'useApp' || ctx.db.agents.length === 0
  return (
    <div className="setUp" aria-live="polite">
      <Head
        tone={problems.length ? 'warn' : 'good'}
        mark={problems.length ? <TriangleAlert /> : <Check />}
      >
        {problems.length
          ? t('apps.readyExcept', { name, count: problems.length })
          : t('apps.ready', { name })}
      </Head>
      {problems.length > 0 && (
        <>
          <PartList rows={problems} />
          <button className="btn" disabled={again} onClick={() => void ctx.setUp(repair(a, use))}>
            <RefreshCw />
            {t('apps.tryAgain')}
          </button>
        </>
      )}
      <p>{t('apps.readyBody')}</p>
      <Request ctx={ctx} a={a} app={app.id} task={task} write={write} client={run.client} />
      <div className="between setUpEnd">
        <button className="link" onClick={another}>
          {t('apps.setUpAnother')}
        </button>
        <button className="link" onClick={() => openAgent(a.id)}>
          {t('apps.openProject')}
          <ArrowRight />
        </button>
      </div>
    </div>
  )
}

function Head({ mark, tone, children }: { mark: ReactNode; tone?: MarkTone; children: string }) {
  return (
    <h2 className="flex">
      <ShelfMark tone={tone}>{mark}</ShelfMark>
      {children}
    </h2>
  )
}
