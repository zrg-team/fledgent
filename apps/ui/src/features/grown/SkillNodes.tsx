import { clients, maxSkills, type Client } from '@fledgent/contracts'
import {
  Check,
  ChevronDown,
  CircleCheck,
  Clock,
  FileText,
  FlaskConical,
  GraduationCap,
  MessagesSquare,
  Square,
} from 'lucide-react'
import { type CSSProperties, type ReactNode, useState } from 'react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { Logo } from '../../components/Logo'
import { Pick } from '../../components/Pick'
import { Signal } from '../../components/Signal'
import { useI18n } from '../../i18n/I18nProvider'
import { allNames, names } from '../../lib/clients'
import { learnsAlone } from '../../lib/evaluation'
import { AutoTag } from '../grow/AutoTag'
import { TestNote } from '../grow/TestNote'
import type { Open } from './model'
import { Parts } from './Parts'
import { Rail, stageIcons, type Act } from './Rail'
import { StepsAhead } from './StepsAhead'
import type { Tests } from './useTests'
import { asks, nameOf, open as canTest, rangesOf, stageOf, stages, type Way } from './ways'

/** Every skill on its way: one row for each, with a line from its source to the project. */
export function SkillNodes({
  ctx,
  ways,
  tests,
  port,
  open,
}: {
  ctx: Ctx
  ways: Way[]
  tests: Tests
  port: Port
  open: Open
}) {
  const { t, fmt } = useI18n()
  // What was left out before somebody came is folded. One that is left out now stays in its place.
  const [before] = useState(() => new Set(ways.filter((w) => w.state === 'same').map((w) => w.key)))
  const [all, showAll] = useState(false)
  const old = ways.filter((w) => w.state === 'same' && before.has(w.key)),
    shown = all ? ways : ways.filter((w) => !old.includes(w))
  return (
    <section className="node wayCard" data-move="skills" {...(!ways.length && port('skills', 'agent~'))}>
      <header className="nodeHead wayTop">
        <GraduationCap />
        <strong className="cut">{t('grown.skillsTitle')}</strong>
        <Acts ways={ways} tests={tests} />
      </header>
      <div className="wayHead">
        <Now ctx={ctx} ways={ways} tests={tests} />
        {/* Before there is a skill, the steps below have these names. */}
        <span className="rail" role="group" aria-label={t('way.label')} hidden={!ways.length}>
          {stages.map((stage) => {
            const Icon = stageIcons[stage],
              here = ways.filter((w) => w.state !== 'same' && stageOf(w) === stage),
              name = 'stage-' + stage
            return (
              <button
                key={stage}
                className="stageHead"
                data-some={!!here.length || undefined}
                data-tip={t(`way.tell_${stage}`)}
                data-side="top"
                {...port(name, '', [name, ...here.map((w) => 'skill-' + w.key)].join('\n'))}
                onClick={() => open({ pane: 'skills' })}
              >
                <Icon />
                <span>{t(`way.${stage}`)}</span>
                <em>{fmt.number(here.length)}</em>
              </button>
            )
          })}
        </span>
      </div>
      <Waits ctx={ctx} ways={ways} tests={tests} />
      {shown.map((w, i) => (
        <Row key={w.key} w={w} nth={i} port={port} open={open} act={actOf(w, tests)} />
      ))}
      {!ways.length && <StepsAhead />}
      {!!old.length && (
        <button className="nodeRow nodeSub wayOld" aria-expanded={all} onClick={() => showAll(!all)}>
          <span>{t('way.leftCount', { count: old.length })}</span>
          <em>{t('way.leftWhy')}</em>
          <ChevronDown />
        </button>
      )}
    </section>
  )
}

/** What a click on the next stop of a skill does. */
function actOf(w: Way, tests: Tests): Act | undefined {
  if (w.state === 'ready') return tests.fits([w]) ? { run: () => tests.add(w) } : undefined
  if (!canTest(w) || !tests.can([w])) return undefined
  return { run: () => void tests.start([w]), tip: tests.hint(w) }
}
/** Where the wire of a skill goes. One that is left out goes nowhere. */
const target = (w: Way) => (w.grown ? 'agent' : w.state === 'same' ? '' : 'agent~')

function Row({
  w,
  nth,
  port,
  open,
  act,
}: {
  w: Way
  /** The lines draw themselves one after the other. */
  nth: number
  port: Port
  open: Open
  act?: Act
}) {
  const { t } = useI18n()
  const from = w.file
    ? [
        t('way.from', { source: nameOf(w.file) }),
        t('way.linesOf', { count: w.count, lines: rangesOf(w.skill) }),
      ]
    : [
        t('way.from', { source: t('common.sessions', { count: w.count }) }),
        w.clients.map((c) => names[c]).join(', '),
      ]
  return (
    <div
      className="nodeRow wayRow"
      data-s={w.state}
      style={{ '--nth': nth } as CSSProperties}
      {...port('skill-' + w.key, target(w))}
    >
      <button
        className="wayOpen"
        aria-label={[w.label, ...from].join(', ')}
        title={w.label}
        onClick={() => open({ pane: 'skill', key: w.key })}
      />
      {w.file ? <FileText /> : <MessagesSquare />}
      <span className="wayName">
        <span className="nodeName">
          <b className="cut">{w.label}</b>
          {w.grown && <AutoTag of={w.grown.s} />}
        </span>
        <Parts of={from} />
      </span>
      <Rail w={w} act={act} />
    </div>
  )
}

/** What happens now, in a few words. */
function Now({ ctx, ways, tests: { run } }: { ctx: Ctx; ways: Way[]; tests: Tests }) {
  const { t } = useI18n()
  const waiting = ways.filter(asks).length,
    queued = ways.filter((w) => w.state === 'line').length,
    untested = ways.filter((w) => w.state === 'added' && w.before === undefined).length
  function say(): [ReactNode, string, string?] {
    if (run)
      return [
        <Signal state="working" />,
        run.now ? t('way.running', { client: names[run.client], count: run.now }) : t('review.starting'),
      ]
    // Those that the project has already do not go this way again.
    if (ctx.doing === 'testSkills') return [<Signal state="working" />, t('way.testsAdded')]
    if (waiting) return [<Signal state="waiting" />, t('way.wait', { count: waiting })]
    if (queued) return [<Clock />, t('way.queued', { count: queued })]
    const next = t(learnsAlone(ctx.a) ? 'way.restAuto' : 'way.restByHand')
    if (untested) return [<Check />, t('way.restSome', { count: untested }), next]
    return ways.length ? [<CircleCheck />, t('way.rest'), next] : [null, t('way.empty')]
  }
  const [mark, text, hint] = say()
  return (
    <span
      className="wayNow"
      aria-live="polite"
      data-asks={(!run && !!waiting && ctx.doing !== 'testSkills') || undefined}
    >
      {mark}
      <span className="cut" title={hint ?? text}>
        {text}
      </span>
    </span>
  )
}

/** What the user can do with all of them at once. */
function Acts({ ways, tests }: { ways: Way[]; tests: Tests }) {
  const { t } = useI18n()
  const { run, client } = tests,
    list = ways.filter(canTest)
  if (run)
    return (
      <>
        {run.total > 1 && <em>{t('way.doneOf', { done: run.done, total: run.total })}</em>}
        {run.byHand && (
          <button className="btn small" onClick={tests.stop}>
            <Square />
            {t('review.stop')}
          </button>
        )}
      </>
    )
  if (!list.length || !client || !tests.can(list)) return null
  return (
    <>
      <em>{tests.price(list)}</em>
      <Pick<Client>
        name="small"
        label={t('review.testedBy')}
        align="right"
        chosen={client}
        choose={tests.choose}
        items={tests.ready.map((c) => ({
          id: c,
          name: names[c],
          mark: <Logo index={clients.indexOf(c)} />,
        }))}
      />
      <button
        className="btn primary small"
        data-tip={t('way.startHint')}
        onClick={() => void tests.start(list)}
      >
        <FlaskConical />
        {t('way.start', { count: list.length })}
      </button>
    </>
  )
}

/** What stands in the way of the tests. Mostly there is nothing to say. */
function Waits({ ctx, ways, tests }: { ctx: Ctx; ways: Way[]; tests: Tests }) {
  const { t, fmt } = useI18n()
  const fresh = ways.filter((w) => canTest(w) && !w.grown).length,
    { free } = tests
  if (tests.run) return null
  return (
    <>
      <TestNote a={ctx.a} as={Line} />
      {!tests.client && ways.some(canTest) && (
        <Line kind="warn">{t('review.noClient', { clients: fmt.list(allNames, 'or') })}</Line>
      )}
      {!!tests.client && fresh > free && (
        <Line kind="warn">
          {free > 0
            ? t('way.places', { count: free, most: maxSkills })
            : t('way.noPlace', { most: maxSkills })}
        </Line>
      )}
    </>
  )
}
const Line = ({ children, kind }: { children: ReactNode; kind?: string }) => (
  <p className="nodeRow wayNote" data-asks={!!kind || undefined}>
    {children}
  </p>
)
