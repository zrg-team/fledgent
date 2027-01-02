import type { View } from '@fledgent/contracts'
import { PanelsTopLeft, Workflow } from 'lucide-react'
import { memo, useCallback, useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { useBoard } from '../../components/canvas/useBoard'
import { Choices } from '../../components/Choices'
import { Fact, PageBar } from '../../components/PageBar'
import { useI18n } from '../../i18n/I18nProvider'
import { learnsAlone } from '../../lib/evaluation'
import { kitOf } from '../../lib/kit'
import { part } from '../../lib/part'
import type { LiveState } from '../../lib/useLive'
import { useShared, useSteady } from '../../lib/useSteady'
import { useTests } from '../grown/useTests'
import { useGuides } from '../guides/useGuides'
import { apartOf } from '../memory/apart'
import { Dock, ProjectActions } from '../map/Dock'
import { useOptimize } from '../optimize/useOptimize'
import { useSetups } from '../setup/store'
import { TestSkills } from '../skills/TestSkills'
import { driftOf } from '../sync/model'
import { useSync } from '../sync/useSync'
import { useFolds, useMapView } from './folds'
import { connected, type Reveal } from './model'
import { LatestWork } from '../work/LatestWork'
import { useAlone } from './useAlone'
import { useWhole } from './useWhole'

const OptimizePanel = part(() => import('../optimize/OptimizePanel').then((m) => m.OptimizePanel))
const SkillMap = part(() => import('../map/SkillMap').then((m) => m.SkillMap))
const Board = part(() => import('./Board').then((m) => m.Board))
const Summary = part(() => import('./Summary').then((m) => m.Summary), 'summary')

/** The first page of a project: everything about it at one look, and the way to all other pages. */
export const Overview = memo(function Overview({
  ctx,
  now,
  initial,
}: {
  ctx: Ctx
  now: LiveState
  initial: string
}) {
  // How one skill was made is a map of its own.
  const [name, open] = useState(initial),
    back = useCallback(() => open(''), [])
  const skill = ctx.a.policy.skills?.find((s) => s.name === name)
  return skill ? (
    <SkillMap key={name} ctx={ctx} s={skill} open={(s) => open(s.name)} back={back} />
  ) : (
    <WholeProject ctx={ctx} now={now} />
  )
})

/** Where nothing grows yet, the first step has to be in view. Otherwise the map starts closed. */
const firstSteps = (a: View) =>
  a.policy.skills?.length || a.documents?.drafts.length || a.trial || learnsAlone(a)
    ? []
    : ['documents']

/** So long the node that a click has led to stands out. */
const standsOut = 2600

function WholeProject({ ctx: given, now }: { ctx: Ctx; now: LiveState }) {
  const { t, fmt } = useI18n()
  const alone = useAlone(given),
    { ctx } = alone,
    { a } = ctx
  const [map, switchView] = useMapView(a.id)
  const whole = useWhole(ctx, now.live, alone.on.memories),
    guides = useGuides(a.id, a.version),
    look = useSync(a.id, a.version, guides),
    tests = useTests(ctx),
    optimize = useOptimize(ctx),
    folds = useFolds(a.id, firstSteps(a))
  const own = connected(a),
    apart = useShared(alone.on.share ? undefined : apartOf(whole.memory?.list, own)),
    drift = useShared(driftOf(look, a, own, alone.on.sync))
  /** The node that something else on the map has just led to. It stands out for a moment. */
  const [seen, see] = useState(''),
    [testing, test] = useState<string[]>()
  // Nodes keep apart by themselves, also when one that somebody has moved gets longer.
  const board = useBoard(a.id + (folds.all ? '/whole-details' : '/whole'), undefined, true)
  const { reveal } = useSteady({
    reveal: ((ids, port) => {
      folds.show(ids)
      if (!map) switchView(true)
      see(port)
    }) satisfies Reveal as Reveal,
  })
  useEffect(() => {
    if (!seen) return
    const timer = setTimeout(() => see(''), standsOut)
    return () => clearTimeout(timer)
  }, [seen])
  function mode(next: boolean) {
    folds.setAll(next)
    board.home()
  }
  const unfinished = useSetups().left(a.id)
  const { waiting } = whole,
    { nodes } = waiting,
    deciding = nodes.length > 0 && !folds.all && nodes.every(folds.isOpen)
  /** Opens every node in which something waits, so that all of it can be decided on the map. */
  function decide() {
    if (deciding) return mode(false)
    if (!nodes.length) return see('running')
    folds.only(nodes)
    board.home()
  }
  const { week, bytes } = whole
  return (
    <>
      <PageBar
        lead={
          <Choices
            name="overviewSwitch"
            label={t('overview.view')}
            items={[
              { id: false, name: t('overview.summary'), icon: PanelsTopLeft },
              { id: true, name: t('overview.map'), icon: Workflow },
            ]}
            chosen={map}
            choose={switchView}
          />
        }
        facts={
          map && (
            <>
              {week && (
                <Fact>{t('overview.tokensWeek', { tokens: fmt.compact(week.tokens) })}</Fact>
              )}
              {bytes !== undefined && (
                <Fact>{t('overview.onDisk', { size: fmt.bytes(bytes) })}</Fact>
              )}
            </>
          )
        }
      >
        <LatestWork ctx={ctx} />
        {map && (
          <Choices
            label={t('map.detailLevel')}
            items={[
              { id: false, name: t('map.compact') },
              { id: true, name: t('map.details') },
            ]}
            chosen={folds.mode}
            choose={mode}
          />
        )}
        {unfinished && (
          <button className="btn small whAsk" onClick={() => ctx.finishSetup(a.id)}>
            {t('setup.goOn')}
          </button>
        )}
        {!map && <ProjectActions ctx={ctx} optimize={optimize} />}
        {map && waiting.count > 0 && (
          <button
            className="btn small whAsk"
            aria-expanded={deciding}
            data-tip={t('overview.waitsAbout')}
            onClick={decide}
          >
            {t('overview.waits', { count: waiting.count })}
          </button>
        )}
      </PageBar>
      {map ? (
        <Board
          {...{
            ctx,
            board,
            whole,
            alone,
            guides,
            look,
            apart,
            drift,
            folds,
            reveal,
            seen,
            tests,
            test,
          }}
          dock={<Dock ctx={ctx} optimize={optimize} />}
        />
      ) : (
        <Summary {...{ ctx, whole, now, guides, look, reveal }} autoSync={alone.on.sync} />
      )}
      {optimize.open && <OptimizePanel ctx={ctx} now={optimize} />}
      {testing && (
        <TestSkills ctx={ctx} kit={kitOf(a)} ids={testing} close={() => test(undefined)} />
      )}
    </>
  )
}
