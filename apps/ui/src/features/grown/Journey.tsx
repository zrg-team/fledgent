import { clients, ownDraftTests, type Client, type Skill } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import {
  Check,
  ChevronRight,
  FileText,
  FlaskConical,
  LoaderCircle,
  MessagesSquare,
  Minus,
  Play,
  RotateCcw,
  SquareTerminal,
  Undo2,
  Upload,
  X,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { Compare } from '../../components/Compare'
import { Gain } from '../../components/Gain'
import { Grade } from '../../components/Grade'
import { Meter } from '../../components/Meter'
import { More } from '../../components/More'
import { RuleText } from '../../components/RuleText'
import { useI18n } from '../../i18n/I18nProvider'
import { allNames, names } from '../../lib/clients'
import { cameFrom } from '../../lib/skills'
import { Advanced } from '../grow/Advanced'
import { Checks } from '../skills/Checks'
import { rulesOf, type Open, type Score } from './model'
import { SessionResults } from './SessionResults'
import { Use } from './Use'
import type { Tests } from './useTests'
import { nameOf, rangesOf, type Way } from './ways'

type Props = {
  ctx: Ctx
  w: Way
  tests: Tests
  /** Opens the dialog that tests skills which the project has already. */
  test: (ids: string[]) => void
}

/** `asks` waits for the user, `ahead` comes, and `never` will not be reached. */
type At = 'done' | 'now' | 'ahead' | 'asks' | 'never'
/** One stop of the way, with everything that is known about it. */
function Leg({
  at,
  title,
  note,
  children,
}: {
  at: At
  title: ReactNode
  note?: ReactNode
  children?: ReactNode
}) {
  return (
    <li data-at={at}>
      <i>{at === 'done' ? <Check /> : at === 'never' ? <Minus /> : null}</i>
      <div>
        <h3>{title}</h3>
        {note && <small>{note}</small>}
        {children}
      </div>
    </li>
  )
}

/** The whole way of one skill: its source, its text, its test and what your project does with it. */
export function Journey({ open, ...props }: Props & { open: Open }) {
  const { t, fmt } = useI18n()
  const { ctx, w } = props
  const at = w.skill?.proof?.at
  return (
    <ol className="journey">
      <Leg at="done" title={t('way.come')}>
        <Sources ctx={ctx} w={w} open={open} />
      </Leg>
      {w.skill ? (
        <Leg at="done" title={t('way.teaches')} note={at && t('way.written', { time: fmt.moment(at) })}>
          <Taught s={w.skill} />
          <Quality w={w} />
        </Leg>
      ) : (
        <Leg at="done" title={t('way.teaches')} note={t('way.fromSessions')} />
      )}
      <Test {...props} />
      <End {...props} />
    </ol>
  )
}

function Sources({ ctx: { a }, w, open }: { ctx: Ctx; w: Way; open: Open }) {
  const { t } = useI18n()
  if (w.file) {
    const name = nameOf(w.file),
      folder = w.file.slice(0, -name.length - 1),
      lines = t('way.linesOf', { count: w.count, lines: rangesOf(w.skill) })
    return (
      <button className="cameFrom" onClick={() => open({ pane: 'document', key: w.file! })}>
        <FileText />
        <span>
          <b>{name}</b>
          <small>{[folder, lines].filter(Boolean).join(' · ')}</small>
        </span>
        <ChevronRight />
      </button>
    )
  }
  const from = w.skill
    ? [...w.skill.source_trajectories, ...(w.skill.validation ?? [])]
    : [...(a.trial?.train ?? []), ...(a.trial?.validation ?? [])]
  return clients
    .filter((c) => cameFrom(from, c))
    .map((c: Client) => (
      <button key={c} className="cameFrom" onClick={() => open({ pane: 'client', key: c })}>
        <MessagesSquare />
        <span>
          <b>{names[c]}</b>
          <small>
            {t('common.sessions', { count: from.filter((id) => id.startsWith(c + '-')).length })}
          </small>
        </span>
        <ChevronRight />
      </button>
    ))
}

/** What it says, with the line of the document beside each rule. */
function Taught({ s }: { s: Skill }) {
  const { t } = useI18n()
  const left = s.proof?.omitted?.length ?? 0
  return (
    <>
      <ul className="taught">
        {rulesOf(s).map((text) => {
          const line = s.proof?.refs?.find((r) => r.line === text)?.id.split('#L')[1]
          return (
            <li key={text}>
              <span>
                <RuleText text={text} />
              </span>
              {line && <em>L{line}</em>}
            </li>
          )
        })}
      </ul>
      {!!left && <small>{t('way.notTaken', { count: left })}</small>}
    </>
  )
}
/** What the checks on this computer say about its text. */
function Quality({ w }: { w: Way }) {
  const { t } = useI18n()
  const kit = w.grown?.kit
  // A new text for it was not checked yet.
  if (!kit || w.state !== 'added') return null
  return (
    <More
      title={
        <>
          <Grade grade={kit.grade} score={kit.score} />
          <span className="grow">{t('skills.gradeScore', { grade: kit.grade, score: kit.score })}</span>
        </>
      }
    >
      <Checks checks={kit.checks} />
    </More>
  )
}

/** Its buttons are in the way as soon as the project does the same by itself. */
function Acts({ quiet, children }: { quiet?: boolean; children: ReactNode }) {
  const all = <div className="detailsActs">{children}</div>
  return quiet ? <Advanced>{all}</Advanced> : all
}

/** The five questions of a test. The second to the fourth are asked at the same time. */
const steps = [1, 2, 3, 4, 5] as const
/** Each of them, up to the one that is asked now. */
function Steps({ done }: { done: number }) {
  const { t } = useI18n()
  return (
    <ol className="testSteps" aria-live="polite">
      {steps.map((n) => {
        const now = n === done + 1
        return (
          <li key={n} data-s={n <= done ? 'done' : now ? 'now' : undefined}>
            {n <= done ? <Check /> : now ? <LoaderCircle className="turning" /> : <i className="spot" />}
            {t(`way.step_${n}`)}
          </li>
        )
      })}
    </ol>
  )
}

function Test({ ctx, w, tests, test }: Props) {
  const { t, fmt } = useI18n()
  const { a } = ctx
  const alone = !!a.grow?.[w.file ? 'documents' : 'sessions'],
    client = a.evaluation?.[w.file ? 'documents' : 'sessions']?.client ?? tests.client,
    queued = !!a.documents?.queue?.names.includes(w.key)
  const problem = w.problem && translateText(w.problem, t)
  const byHand = (
    <>
      <button
        className="btn primary small"
        disabled={!tests.can([w])}
        data-tip={tests.hint(w)}
        onClick={() => void tests.start([w])}
      >
        {w.state === 'failed' ? <RotateCcw /> : <Play />}
        {t(w.state === 'failed' ? 'way.tryAgain' : 'way.testIt')}
      </button>
      {!w.trial && (
        <button className="btn small" onClick={() => tests.add(w)}>
          {t('review.addUntested')}
        </button>
      )}
      <button className="btn small" onClick={() => tests.dismiss(w)}>
        {t('common.dismiss')}
      </button>
    </>
  )
  switch (w.state) {
    case 'asks':
    case 'failed':
      return (
        <Leg
          at="asks"
          title={t(w.state === 'asks' ? 'way.asksTitle' : 'way.failedTitle')}
          note={
            problem ??
            (tests.client
              ? t('way.asksHint', { questions: tests.price([w]) })
              : t('review.noClient', { clients: fmt.list(allNames, 'or') }))
          }
        >
          <Acts>{byHand}</Acts>
          {w.trial && (
            <button className="link" onClick={() => ctx.go('studio')}>
              {t('studio.exactContent')} <ChevronRight size={14} />
            </button>
          )}
        </Leg>
      )
    case 'old':
      return (
        <Leg at="asks" title={t('way.oldTitle')} note={t('way.oldHint')}>
          <Acts>
            {!w.file && (
              <button
                className="btn primary small"
                disabled={ctx.working}
                onClick={() => void tests.renew()}
              >
                <RotateCcw />
                {t('way.renew')}
              </button>
            )}
            <button className="btn small" onClick={() => tests.dismiss(w)}>
              {t('common.dismiss')}
            </button>
          </Acts>
        </Leg>
      )
    case 'line':
      return (
        <Leg at="now" title={t('way.lineTitle')} note={problem ?? t('way.lineHint')}>
          {alone && !queued && <Acts quiet>{byHand}</Acts>}
        </Leg>
      )
    case 'testing':
      return (
        <Leg
          at="now"
          title={t('way.testingTitle', { client: client ? names[client] : '' })}
          note={!w.file && t('way.sessionStep', { count: w.step })}
        >
          {w.file ? <Steps done={w.step} /> : <Meter value={Math.min(1, w.step / w.steps)} />}
          <Questions open={() => void tests.watch(w)} />
        </Leg>
      )
    default:
      return <Tested ctx={ctx} w={w} tests={tests} test={test} alone={alone} />
  }
}

/** Leads to what the client was asked, which is what the numbers are made of. */
function Questions({ open }: { open?: () => void }) {
  const { t } = useI18n()
  return (
    open && (
      <button className="link" onClick={open}>
        <SquareTerminal />
        {t('terminals.openRun')}
      </button>
    )
  )
}

/** What its tests have shown: with sessions of the project, by a client, or both. */
function Tested({ ctx, w, tests, test, alone }: Props & { alone: boolean }) {
  const { t, fmt } = useI18n()
  const kit = w.state === 'added' ? w.grown?.kit : undefined,
    done = kit ? kit.test : w.test,
    from = ctx.a.evaluation?.documents?.client
  const again = kit
    ? () => test([kit.id])
    : !w.trial && w.state === 'same'
      ? () => void tests.start([w])
      : undefined
  const scores: Score[] =
    (w.state === 'added' && w.grown?.scores) ||
    (w.before === undefined || w.after === undefined
      ? []
      : [{ by: w.file ? 'client' : 'sessions', before: w.before, after: w.after }])
  if (!scores.length)
    return (
      <Leg
        at="never"
        title={t(w.state === 'added' ? 'way.untestedTitle' : 'way.asksTitle')}
        note={
          w.state !== 'added'
            ? t('way.topicHint')
            : alone && w.file
              ? t('grown.untestedAuto', { count: ownDraftTests })
              : t('grown.untestedHint')
        }
      >
        {again && (
          <Acts quiet={alone}>
            <button className="btn small" disabled={ctx.working} onClick={again}>
              <FlaskConical />
              {t('way.testIt')}
            </button>
          </Acts>
        )}
      </Leg>
    )
  return scores.map(({ by, before, after }) => {
    const client = done?.client ?? from
    return (
      <Leg
        key={by}
        at="done"
        title={
          by === 'sessions'
            ? t('way.testedSessions', {
                count: w.skill?.validation?.length ?? ctx.a.trial?.validation.length ?? 0,
              })
            : t('way.testedTitle', { client: client ? names[client] : t('common.client') })
        }
        note={by === 'client' && done && fmt.moment(done.at)}
      >
        <div className="grownScore">
          <Compare before={before} after={after} />
          <b className={after > before ? 'grownGain' : ''}>
            <Gain from={before} to={after} />
          </b>
        </div>
        {by === 'sessions' ? (
          w.skill && <SessionResults s={w.skill} />
        ) : (
          <>
            {before === 1 && after === 1 && <small>{t('grown.easyHint')}</small>}
            {done?.trigger !== undefined && (
              <small>{t('grown.picked', { percent: Math.round(done.trigger * 100) + '%' })}</small>
            )}
            <More title={t('way.howTested')}>
              <Steps done={steps.length} />
              <Questions open={tests.read(w)} />
              {again && (
                <button className="btn small" disabled={ctx.working} onClick={again}>
                  <RotateCcw />
                  {t('grown.testAgain')}
                </button>
              )}
            </More>
          </>
        )}
      </Leg>
    )
  })
}

/** Where the way ends, or what it still needs to get there. */
function End({ ctx, w, tests }: Props) {
  const { t, fmt } = useI18n()
  const { a } = ctx,
    { proof, auto } = w.skill ?? {},
    /** The text that the project uses until the new one is there. */
    older = w.grown?.s.proof?.appliedRev
  const alone = !!a.grow?.[w.file ? 'documents' : 'sessions']
  const dismiss = (
    <button className="btn small" onClick={() => tests.dismiss(w)}>
      <X />
      {t('common.dismiss')}
    </button>
  )
  if (w.state === 'added')
    return (
      <Leg
        at="done"
        title={
          proof?.appliedRev != null ? t('way.addedTitle', { rev: proof.appliedRev }) : t('way.added')
        }
        note={
          proof?.appliedAt &&
          t(auto ? 'way.addedBy' : 'way.addedByYou', { time: fmt.moment(proof.appliedAt) })
        }
      >
        {a.canUndo && proof?.appliedRev === a.rev && (
          <button
            className="btn small"
            data-tip={t('way.undoHint', { rev: a.rev })}
            onClick={() => void ctx.send({ op: 'rollback' })}
          >
            <Undo2 />
            {t('way.undo')}
          </button>
        )}
        {w.grown && <Use ctx={ctx} g={w.grown} />}
      </Leg>
    )
  if (w.state === 'ready')
    return (
      <Leg at="asks" title={t('way.readyTitle')} note={t('way.readyHint')}>
        <Acts>
          <button
            className="btn primary small"
            disabled={!w.grown && tests.free <= 0}
            onClick={() => tests.add(w)}
          >
            <Upload />
            {t('overview.publish')}
          </button>
          {dismiss}
        </Acts>
      </Leg>
    )
  if (w.state === 'same')
    return (
      <Leg at="never" title={t('way.leftTitle')} note={t('way.leftHint')}>
        <Acts quiet={alone}>
          {!w.trial && (
            <button className="btn small" onClick={() => tests.add(w)}>
              <Check />
              {t('review.addAnyway')}
            </button>
          )}
          {dismiss}
        </Acts>
      </Leg>
    )
  return (
    <Leg
      at="ahead"
      title={t('way.aheadTitle')}
      note={older === undefined ? t('way.aheadHint') : t('way.aheadUpdate', { rev: older })}
    />
  )
}
