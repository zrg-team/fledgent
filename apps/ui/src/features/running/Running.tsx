import type { LiveService } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { Container } from 'lucide-react'
import { memo, useCallback, useMemo, useState } from 'react'
import type { Ctx } from '../../app/context'
import { port, useBoard } from '../../components/canvas/useBoard'
import { Notice } from '../../components/Notice'
import { PageBar } from '../../components/PageBar'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import type { LiveState } from '../../lib/useLive'
import { useLocal } from '../../lib/useLocal'
import { useShared } from '../../lib/useSteady'
import { TeamApprovals } from '../team/TeamApprovals'
import { useTeam } from '../team/store'
import { queuedAnswers, withMembers } from './team'
import { Board } from './Board'
import { Details } from './Details'
import { Empty } from './Empty'
import { ActsContext, useMakeActs } from './acts'
import { useAsking } from './asks/useAsking'
import type { Selection } from './nodes'
import { Orb } from './Orb'
import { RunningSearch, type Matches } from './RunningSearch'
import { Totals } from './Totals'
import { frontOf } from './builds'
import { servicesOf } from './services'
import { useBuilds } from './useBuilds'
import { useContainers } from './useContainers'
import { useKept } from './useKept'
import { SourceNode } from './SourceNode'
import { useSource } from './useSource'
import { useUsual, useWork } from './useWork'

const none: LiveService[] = []

/** A live map of everything that runs in the folder of this agent. */
export const Running = memo(function Running({ ctx, now }: { ctx: Ctx; now: LiveState }) {
  const { t } = useI18n()
  const live = useLocal(now.live)
  const { id, icon } = ctx.a
  const team = useTeam(id, 'queue')
  const queued = useMemo(() => queuedAnswers(team.questions), [team.questions])
  const scanned = useWork(id, useKept(live)),
    usual = useUsual(id)
  const [sel, open] = useState<Selection | undefined>(() =>
    ctx.tab.startsWith('question/')
      ? { pane: 'session', id: ctx.tab.slice('question/'.length) }
      : undefined,
  )
  const members = useShared(
    useMemo(
      () => withMembers(scanned, ctx.terminals.list, live?.runs ?? [], id, icon, team.members),
      [scanned, ctx.terminals.list, live?.runs, id, icon, team.members],
    ),
  )
  const asking = useAsking(members, sel),
    { sessions } = asking
  const { seen: containers, refresh } = useContainers(id, true)
  const builds = useBuilds(id, ctx.a.settings.builds !== false)
  const source = useSource(id, scanned)
  const services = useShared(
    useMemo(() => (live ? servicesOf(live, containers) : none), [live, containers]),
  )
  const acts = useMakeActs(ctx, refresh)
  const board = useBoard(ctx.a.id + '/sessions', undefined, true, 320)
  const news = useMemo(
    () => live && sessions && { live, sessions, containers, builds, services, source },
    [live, sessions, containers, builds, services, source],
  )
  const [matches, show] = useState<Matches>()
  const boxes = !!containers?.containers.length
  // Runs that are over are no reason to hide how an agent is started.
  const busy = !!builds && frontOf(builds).length > 0
  const hasMap = !!news && !!(news.sessions.length || news.live.programs.length || boxes || busy)
  const close = useCallback(() => open(undefined), [])

  return (
    <ActsContext value={acts}>
      <PageBar
        facts={
          sessions &&
          live && (
            <Totals
              {...{ live, sessions, containers, builds, source, open, asking }}
              problem={now.problem}
            />
          )
        }
      >
        {hasMap && <RunningSearch key={id} root={ctx.a.root} {...news} show={show} />}
      </PageBar>
      {!!team.members.length && <TeamApprovals project={id} />}
      {!!queued.length && (
        <button className="btn ghost" title={queued.join(', ')} onClick={() => ctx.go('team')}>
          <span className="cut">
            {t('terminals.queuedAnswer', { count: queued.length })} · {queued.slice(0, 4).join(', ')}
            {queued.length > 4 && '…'}
          </span>
        </button>
      )}
      {now.problem && <Notice kind="warn">{translateText(now.problem, t)}</Notice>}
      {!live && !now.problem && (
        <div className="blank rnBlank isLoading" role="status">
          <Orb client={ctx.client} state="working" />
          <p>{t('running.looking')}</p>
        </div>
      )}
      {live && live.unread.length > 0 && (
        <Notice kind="warn">
          {t('running.unread', {
            clients: live.unread.map((c) => names[c]).join(', '),
          })}
        </Notice>
      )}
      {live &&
        sessions &&
        !sessions.length &&
        !live.programs.length &&
        !boxes &&
        !busy &&
        !queued.length &&
        !now.problem &&
        !live.unread.length && <Empty ctx={ctx} />}
      {containers?.problem && containers.file && (
        <p className="rnHint" role="status">
          <Container />
          {t(`containers.${containers.problem}`, { file: containers.file })}
        </p>
      )}
      {/* After the agents have stopped, their work can still wait to be committed. */}
      {live && sessions && !hasMap && !!source?.places.length && (
        <div className="rnLone">
          <SourceNode
            {...{ sessions, port, open }}
            root={ctx.a.root}
            seen={source}
            runs={builds?.runs}
          />
        </div>
      )}
      {hasMap && (
        <Board
          agent={ctx.a.id}
          root={ctx.a.root}
          news={news}
          usual={usual}
          board={board}
          matches={matches}
          sel={sel}
          asking={asking}
          open={open}
        />
      )}
      {sel && live && sessions && (
        <Details
          {...{ ctx, sel, live, sessions, containers, builds, services, source, usual, open, close }}
          answered={asking.done}
        />
      )}
    </ActsContext>
  )
})
