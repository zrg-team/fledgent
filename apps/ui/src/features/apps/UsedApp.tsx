import { appOf, type AppUse, type Machine } from '@fledgent/contracts'
import { ChevronRight, CircleCheck, NotebookPen, RefreshCw, Trash2, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { BriefPanel } from './BriefPanel'
import { Cover } from './covers/Cover'
import { appName, isProblem, repair, standing, tokensOf } from './model'
import { PartList } from './PartList'
import { ProgramRow } from './ProgramRow'
import { RemoveApp } from './RemoveApp'
import { Request } from './Request'

/** One app of an agent: at the left what to ask it for, at the right what it is made of. */
export function UsedApp({
  ctx,
  use,
  canRequest,
  machine,
  looking,
  look,
  opened,
  open,
}: {
  ctx: Ctx
  use: AppUse
  canRequest: boolean
  machine?: Machine
  looking: boolean
  look: () => void
  /** Its instructions are open beside the page. */
  opened: boolean
  open: (on: boolean) => void
}) {
  const { t, fmt } = useI18n()
  const { a } = ctx
  const app = appOf(use.id)
  const [task, write] = useState(''),
    [brief, edit] = useState(use.brief),
    [removing, remove] = useState(false)
  // Without the folder every part is missing, and none can be set up.
  const rows = a.folderGone ? [] : standing(a, use, app),
    problems = rows.filter(isProblem)
  const missing = (machine && app?.programs.filter((p) => !machine.programs[p.id])) ?? []
  const count = problems.length + missing.filter((p) => p.need === 'must').length
  const well = !count && !a.folderGone
  const busy = ctx.doing === 'useApp'
  const next = brief.trim()
  const save = () => void ctx.setUp({ ...repair(a, use), brief: next })
  return (
    <section className="card usedApp">
      <header>
        {app && <Cover id={app.id} />}
        <div>
          <h2>{appName(use.id, t)}</h2>
          <p>{app ? t(`appText.${app.id}_line`) : t('apps.gone')}</p>
          <p className="usedState" data-tone={well ? 'good' : 'ask'}>
            {well ? <CircleCheck /> : <TriangleAlert />}
            {a.folderGone
              ? t('projects.folderGone')
              : count
                ? t('apps.problems', { count })
                : t('apps.allReady')}
            <small>{t('apps.since', { time: fmt.time(use.at) })}</small>
          </p>
        </div>
        <button
          className="iconBtn danger"
          aria-label={t('apps.remove')}
          data-tip={t('apps.remove')}
          onClick={() => remove(true)}
        >
          <Trash2 />
        </button>
      </header>
      <div className="usedBody">
        {canRequest && <Request ctx={ctx} a={a} app={app?.id} task={task} write={write} />}
        <div className="usedParts">
          {problems.length > 0 && (
            <>
              <PartList rows={problems} />
              {app && (
                <button className="btn" disabled={busy} onClick={() => void ctx.setUp(repair(a, use))}>
                  <RefreshCw className={busy ? 'turning' : ''} />
                  {t(busy ? 'apps.fixing' : 'apps.fix')}
                </button>
              )}
            </>
          )}
          {missing.length > 0 && (
            <>
              <ul className="rowList">
                {missing.map((p) => (
                  <ProgramRow key={p.id} need={p} machine={machine} looking={looking} copy={ctx.copy} />
                ))}
              </ul>
              <button className="btn" disabled={looking} onClick={look}>
                <RefreshCw className={looking ? 'turning' : ''} />
                {t('apps.checkAgain')}
              </button>
            </>
          )}
          {rows.length > problems.length && (
            <>
              <h3>
                {t('apps.madeOf')} <small>{t('apps.partCount', { count: rows.length })}</small>
              </h3>
              <PartList short rows={rows.filter((r) => !isProblem(r))} />
            </>
          )}
          <button className="usedBrief" aria-expanded={opened} onClick={() => open(!opened)}>
            <NotebookPen />
            <span>
              <b>{t('apps.brief')}</b>
              <small>
                {t('apps.briefRead')} · {t('apps.tokens', { count: tokensOf(use.brief) })}
              </small>
            </span>
            <ChevronRight />
          </button>
        </div>
      </div>
      {opened && (
        <BriefPanel
          use={use}
          text={brief}
          original={app?.brief}
          change={edit}
          save={next && next !== use.brief && !busy && !a.folderGone ? save : undefined}
          close={() => open(false)}
        />
      )}
      {removing && <RemoveApp ctx={ctx} use={use} close={() => remove(false)} />}
    </section>
  )
}
