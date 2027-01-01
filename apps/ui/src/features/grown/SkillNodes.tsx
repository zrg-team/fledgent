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
  Upload,
} from 'lucide-react'
import { memo, type CSSProperties, type ReactNode, useState } from 'react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { Logo } from '../../components/Logo'
import { Pick } from '../../components/Pick'
import { Signal } from '../../components/Signal'
import { useI18n } from '../../i18n/I18nProvider'
import { allNames, names } from '../../lib/clients'
import { learnsAlone } from '../../lib/evaluation'
import { AutoTag } from '../grow/AutoTag'
import { SkillWarning } from '../grow/SkillWarning'
import { TestNote } from '../grow/TestNote'
import { originOf, type Skill } from './growing'
import type { Open } from './model'
import { Parts } from './Parts'
import { PlainRail, Rail, stageIcons, type Act } from './Rail'
import { StepsAhead } from './StepsAhead'
import type { Tests } from './useTests'
import { asks, open as canTest, rangesOf, stageOf, stages, type Way } from './ways'

/** Every skill on its way: one row for each, with a line from its source to the project. */
export const SkillNodes = memo(function SkillNodes({
  ctx,
  skills,
  tests,
  port,
  open,
}: {
  ctx: Ctx
  skills: Skill[]
  tests: Tests
  port: Port
  open: Open
}) {
  const { t, fmt } = useI18n()
  const ways = skills.flatMap((x) => (x.kind === 'text' ? [x.way] : []))
  // What was left out before somebody came is folded. One that is left out now stays in its place.
  const [before] = useState(() => new Set(skills.filter((x) => x.state === 'same').map((x) => x.key)))
  const [all, showAll] = useState(false)
  const old = skills.filter((x) => x.state === 'same' && before.has(x.key)),
    shown = all ? skills : skills.filter((x) => !old.includes(x)),
    /** Every session starts with these, so they are published without a test. */
    ready = skills.filter((x) => x.kind === 'rule' && x.state === 'ready')
  const publish = (x: Skill) =>
    x.kind === 'rule'
      ? ctx.send({ op: 'review', key: x.rule.id, action: 'adopt' })
      : Promise.resolve(false)
  async function publishAll() {
    for (const x of ready) if (!(await publish(x))) break
  }
  return (
    <section
      className="node wayCard"
      data-move="skills"
      {...(!skills.length && port('skills', 'agent~'))}
    >
      <header className="nodeHead wayTop">
        <GraduationCap />
        <strong className="cut">{t('grown.skillsTitle')}</strong>
        {ready.length > 1 && (
          <button className="btn small" disabled={ctx.working} onClick={() => void publishAll()}>
            <Upload />
            {t('overview.publishCount', { count: ready.length })}
          </button>
        )}
        <Acts ways={ways} tests={tests} />
      </header>
      <div className="wayHead">
        <Now ctx={ctx} skills={skills} tests={tests} />
        {/* Before there is a skill, the steps below have these names. */}
        <span className="rail" role="group" aria-label={t('way.label')} hidden={!skills.length}>
          {stages.map((stage) => {
            const Icon = stageIcons[stage],
              here = skills.filter((x) => x.state !== 'same' && stage === stageIn(x)),
              name = 'stage-' + stage
            return (
              <button
                key={stage}
                className="stageHead"
                data-some={!!here.length || undefined}
                data-tip={t(`way.tell_${stage}`)}
                data-side="top"
                {...port(name, '', [name, ...here.map((x) => 'skill-' + x.key)].join('\n'))}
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
      {shown.map((x, i) => (
        <Row
          key={x.key}
          x={x}
          nth={i}
          port={port}
          open={open}
          act={
            x.kind === 'text'
              ? actOf(x.way, tests)
              : x.state === 'ready' && !ctx.working
                ? { run: () => void publish(x) }
                : undefined
          }
        />
      ))}
      {!skills.length && <StepsAhead />}
      {!!old.length && (
        <button className="nodeRow nodeSub wayOld" aria-expanded={all} onClick={() => showAll(!all)}>
          <span>{t('way.leftCount', { count: old.length })}</span>
          {old.every((x) => x.kind === 'text') && <em>{t('way.leftWhy')}</em>}
          <ChevronDown />
        </button>
      )}
    </section>
  )
})

/** What a click on the next stop of a skill does. */
function actOf(w: Way, tests: Tests): Act | undefined {
  if (w.state === 'ready') return tests.fits([w]) ? { run: () => tests.add(w) } : undefined
  if (!canTest(w) || !tests.can([w])) return undefined
  return { run: () => void tests.start([w]), tip: tests.hint(w) }
}
/** What has no test goes from the draft right into the project. */
const stageIn = (x: Skill) => (x.kind === 'text' ? stageOf(x.way) : x.has ? 'added' : 'draft')
/** Where the wire of a skill goes. One that is left out goes nowhere. */
const target = (x: Skill) => (x.has ? 'agent' : x.state === 'same' ? '' : 'agent~')

function Row({
  x,
  nth,
  port,
  open,
  act,
}: {
  x: Skill
  /** The lines draw themselves one after the other. */
  nth: number
  port: Port
  open: Open
  act?: Act
}) {
  const { t } = useI18n()
  const from = [
    t('way.from', { source: originOf(x, t) }),
    x.kind === 'text' && x.file
      ? t('way.linesOf', { count: x.way.count, lines: rangesOf(x.way.skill) })
      : x.clients.map((c) => names[c]).join(', '),
  ]
  const own = x.kind === 'text' ? x.way.grown?.s : x.kind === 'rule' && x.has ? x.rule : undefined
  return (
    <div
      className="nodeRow wayRow"
      data-s={x.state}
      style={{ '--nth': nth } as CSSProperties}
      {...port('skill-' + x.key, target(x))}
    >
      <button
        className="wayOpen"
        aria-label={[x.name, ...from].filter(Boolean).join(', ')}
        title={x.name}
        onClick={() => open({ pane: 'skill', key: x.key })}
      />
      {x.file ? <FileText /> : <MessagesSquare />}
      <span className="wayName">
        <span className="nodeName">
          <b className="cut">{x.name}</b>
          {own && <AutoTag of={own} />}
        </span>
        <Parts of={from} />
      </span>
      {x.kind === 'text' ? <Rail w={x.way} act={act} /> : <PlainRail x={x} act={act} />}
    </div>
  )
}

/** What happens now, in a few words. */
function Now({ ctx, skills, tests: { run } }: { ctx: Ctx; skills: Skill[]; tests: Tests }) {
  const { t } = useI18n()
  const texts = skills.filter((x) => x.kind === 'text')
  const waiting = skills.filter(asks).length,
    queued = texts.filter((x) => x.state === 'line').length,
    untested = texts.filter((x) => x.state === 'added' && !x.proven).length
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
    return texts.length
      ? [<CircleCheck />, t('way.rest'), next]
      : [null, skills.length ? next : t('way.empty')]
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
  // Several can be too many together. One that does not fit alone says so in its own row.
  const adds = ways.some((w) => w.held)
    ? 0
    : ways.filter((w) => !w.grown && (canTest(w) || w.state === 'ready')).length
  if (tests.run) return null
  return (
    <>
      <TestNote a={ctx.a} as={Line} />
      <SkillWarning ctx={ctx} adds={adds} as={Line} />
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
