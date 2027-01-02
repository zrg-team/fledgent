import { HandoffButton } from '../tasks/HandoffButton'
import { external } from '../tasks/runs'
import { TasksButton } from '../tasks/TasksButton'
import type { ElsewhereSession } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { LogIn, SquareTerminal } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { shortPath } from '../../lib/paths'
import { Conversation } from './Conversation'
import { RunMenu, useRunOptions } from './RunFields'
import { useFind } from './find'
import { FindButton } from './FindButton'
import { Locked } from './Locked'
import { MadeButton } from './MadeButton'
import { OutsideMark } from './Mark'
import { keyOf, programOf, titleOf, worksOf } from './model'
import { OutsideState, wanted } from './OutsideRow'
import { PaneTitle } from './Picker'
import { SessionDialogue } from './SessionDialogue'
import { capital } from './Step'
import type { Made } from './useMade'

/** A session of another window: its conversation to read, and the way into the app. */
export function OutsidePane({ ctx, x, made }: { ctx: Ctx; x: ElsewhereSession; made?: Made }) {
  const { t } = useI18n()
  const { outside } = ctx
  const name = keyOf(x),
    busy = outside.moving.has(name),
    title = titleOf(x),
    copy = x.host === 'app',
    app = programOf(x.app) || t('terminals.anotherWindow'),
    problem = outside.problems.get(name) ?? x.problem,
    works = x.state === 'working' && !copy
  const view = ctx.db.agents.find((a) => a.id === x.agent)
  const project = view?.name
  const run = useRunOptions(view, x.client, x.key)
  const source = { client: x.client, key: x.key },
    find = useFind(source)
  const move = (now?: boolean) => void outside.bring(wanted(x), { now, options: run.options })
  const button = t(
    busy
      ? 'terminals.moving'
      : x.copy
        ? 'terminals.open'
        : copy
          ? 'terminals.goOnHere'
          : works
            ? 'terminals.moveLater'
            : 'terminals.moveHere',
  )
  return (
    <section
      className="tmPane tmOutPane"
      data-mood={x.state === 'unknown' ? 'open' : x.state}
      aria-label={title}
    >
      <header>
        <PaneTitle
          mark={<OutsideMark x={x} />}
          title={title}
          about={(project ?? shortPath(x.dir)) + ' · ' + names[x.client]}
          hint={x.dir}
          session={{ id: x.key, copy: ctx.copy }}
        />
        {/* The page says below what went wrong. */}
        {!problem && <OutsideState x={x} busy={busy} />}
        <span className="tmTools">
          {view && !x.copy && !x.waits && <RunMenu run={run} />}
          {project && x.agent && <TasksButton openTask={made?.openTask} ctx={ctx} id={x.agent} run={external(x)} />}
          <HandoffButton id={x.agent} run={external(x)} />
          <FindButton find={find} />
          <MadeButton made={made} />
        </span>
      </header>
      <SessionDialogue ctx={ctx} x={x}>
        <Conversation
          key={name}
          from={source}
          works={x.state === 'working' ? x.since : undefined}
          find={find}
        />
      </SessionDialogue>
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      <Locked
        client={x.client}
        hint={
          busy || x.waits
            ? t('terminals.comesLater')
            : t(x.copy ? 'terminals.lockedCopied' : 'terminals.locked', { button })
        }
      >
        <p>
          {capital(
            t(
              busy
                ? 'terminals.outsideMoving'
                : x.waits
                  ? 'terminals.outsideWaits'
                  : x.copy
                    ? 'terminals.outsideCopied'
                    : copy
                      ? 'terminals.outsideCopy'
                      : works
                        ? 'terminals.outsideWorks'
                        : 'terminals.outsideMove',
              { app },
            ),
          )}
          {!copy && worksOf(x).length > 0 && ' ' + t('terminals.outsideEnds')}
        </p>
        {x.waits ? (
          <>
            <button className="btn" onClick={() => outside.stay(x.client, x.key)}>
              {t('terminals.stay')}
            </button>
            <button className="btn" disabled={busy} onClick={() => move(true)}>
              {t('terminals.moveNow')}
            </button>
          </>
        ) : (
          <>
            {works && (
              <button className="btn" disabled={busy} onClick={() => move(true)}>
                {t('terminals.moveNow')}
              </button>
            )}
            <button className="btn primary" disabled={busy} onClick={() => move()}>
              {x.copy ? <SquareTerminal /> : <LogIn />}
              {button}
            </button>
          </>
        )}
      </Locked>
    </section>
  )
}
