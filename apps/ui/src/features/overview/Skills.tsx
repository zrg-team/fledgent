import { maxOwnRules, type Check, type Note } from '@fledgent/contracts'
import {
  ChevronDown,
  Copy,
  FileSearch,
  Files,
  FlaskConical,
  MessagesSquare,
  Plus,
  RotateCcw,
  Sprout,
  Square,
  SquareTerminal,
  Upload,
  X,
} from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { RuleText } from '../../components/RuleText'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { Change, percent } from '../grown/Rail'
import { asks, open as canTest, type Way, type WayState } from '../grown/ways'
import type { Shared } from './Board'
import { originOf, type Skill, type Why } from '../grown/growing'
import { rowsOf, to } from './shown'
import { Quick, Remove, Row, Scroll } from './parts'

/**
 * Everything that grows in the project, one in each row: where it is from, how far it has come, and
 * how well it works. What the user can do next is a button in the same row.
 */
export function Skills(shared: Shared) {
  const { t } = useI18n()
  const { whole, folds } = shared
  const { shown, hidden } = rowsOf(whole.skills, folds)
  if (!whole.skills.length) return <NoSkills {...shared} />
  return (
    <div className="nodePart whSkills">
      {shown.map((x) => (
        <OneSkill key={x.key} {...shared} x={x} />
      ))}
      {(hidden.length > 0 || folds.isOpen('skills')) && (
        <button
          type="button"
          className="whAll"
          aria-expanded={folds.isOpen('skills')}
          onClick={() => folds.toggle('skills')}
          {...(hidden.length > 0 &&
            shared.port(
              'skills',
              to(
                'agent',
                hidden.some((x) => x.has),
              ),
            ))}
        >
          {hidden.length ? t('overview.others', { count: hidden.length }) : t('overview.fewer')}
          <ChevronDown className="whSign" />
        </button>
      )}
    </div>
  )
}

/** How many of the three steps it has done, and in which color they are drawn. */
const steps: Record<WayState, [done: number, tone: 'ask' | 'live' | 'good' | 'off']> = {
  asks: [1, 'ask'],
  line: [1, 'live'],
  testing: [2, 'live'],
  failed: [2, 'ask'],
  ready: [2, 'ask'],
  old: [1, 'ask'],
  same: [2, 'off'],
  added: [3, 'good'],
}
const words = {
  asks: 'way.draft',
  line: 'way.draft',
  testing: 'overview.testing',
  failed: 'review.state_failed',
  ready: 'way.draft',
  old: 'studio.outdated',
  same: 'way.leftOut',
  added: 'way.added',
} as const satisfies Record<WayState, string>

/** Draft, testing, published: a short bar for each step, and the word for the last one. */
function State({ x }: { x: Skill }) {
  const { t } = useI18n()
  const [most, tone] = steps[x.state],
    // What is ready without a test is still a draft.
    done = x.state === 'ready' && !x.proven ? 1 : most
  return (
    <span className="whState" data-tone={tone}>
      <span className="whSteps" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <i key={n} data-on={n <= done || undefined}>
            {n === 2 && x.state === 'testing' && x.kind === 'text' && (
              <b style={{ width: (x.way.steps ? (x.way.step / x.way.steps) * 100 : 0) + '%' }} />
            )}
          </i>
        ))}
      </span>
      {t(words[x.state])}
    </span>
  )
}

/** What the test of a skill has shown, or what the user can do about it. */
function Next({ ctx, tests, x }: Shared & { x: Skill }) {
  const { t } = useI18n()
  const { working, send } = ctx
  const publish = (disabled: boolean, act: () => unknown) => (
    <Quick
      icon={Upload}
      as="asks"
      name={t('overview.publish')}
      disabled={working || disabled}
      act={act}
    />
  )
  if (x.kind === 'rule')
    return x.state !== 'ready' ? (
      <small>
        {t(
          x.has
            ? 'overview.everySession'
            : !x.why
              ? 'overview.publishedSoon'
              : x.why === 'full'
                ? 'overview.full'
                : 'overview.opposite',
        )}
      </small>
    ) : (
      publish(false, () => send({ op: 'review', key: x.rule.id, action: 'adopt' }))
    )
  if (x.kind === 'checks') {
    const passes = x.checks.reduce((n, c) => n + c.passes, 0)
    return (
      <small>
        <b data-good>{passes}</b>{' '}
        {t('overview.passed', { all: passes + x.checks.reduce((n, c) => n + c.fails, 0) })}
      </small>
    )
  }
  const w = x.way
  if (canTest(w))
    return (
      <Quick
        icon={w.state === 'failed' ? RotateCcw : FlaskConical}
        as="asks"
        name={t(w.state === 'failed' ? 'way.tryAgain' : 'way.testNow')}
        tip={tests.hint(w)}
        disabled={working || !tests.can([w])}
        act={() => tests.start([w])}
      />
    )
  if (w.state === 'ready') return publish(!tests.fits([w]), () => tests.add(w))
  if (w.state === 'testing')
    return <small>{t('way.doneOf', { done: w.step, total: w.steps || '…' })}</small>
  if (w.before !== undefined && w.after !== undefined)
    return (
      <small data-tip={t('overview.proof')}>
        <Change before={w.before} after={w.after} />{' '}
        <span className="whWord">{t('overview.right')}</span>
      </small>
    )
  return <small>{t(w.state === 'line' || w.soon ? 'way.soon' : 'way.untested')}</small>
}

function OneSkill({ x, ...shared }: Shared & { x: Skill }) {
  const { t } = useI18n()
  const { folds, port } = shared
  const id = 'in-skill-' + x.key,
    isOpen = folds.isOpen(id),
    // Nobody can decide about half a sentence.
    whole = isOpen || (x.kind === 'rule' && x.state === 'ready')
  return (
    <div
      className="whItem whSkill"
      data-s={x.state}
      data-open={isOpen || undefined}
      {...port('skill-' + x.key, x.state === 'same' ? '' : to('agent', x.has))}
    >
      <Row id={id} folds={folds} label={x.name}>
        {/* The same sign as on the node that it is from. */}
        {x.file ? <Files /> : <MessagesSquare />}
        <span>
          <b className={whole ? undefined : 'cut'} title={whole ? undefined : x.name}>
            {x.kind === 'rule' ? <RuleText text={x.name} /> : x.name}
          </b>
          <small className="cut" title={x.file}>
            {t('way.from', { source: originOf(x, t) })}
          </small>
        </span>
        <span className="whWay">
          <State x={x} />
          <Next {...shared} x={x} />
        </span>
      </Row>
      {isOpen &&
        (x.kind === 'text' ? (
          <InText {...shared} w={x.way} />
        ) : x.kind === 'rule' ? (
          <InRule ctx={shared.ctx} x={x} rule={x.rule} why={x.why} />
        ) : (
          <InChecks ctx={shared.ctx} checks={x.checks} />
        ))}
    </div>
  )
}

function CopyIt({ act }: { act: () => void }) {
  const { t } = useI18n()
  return <Quick icon={Copy} name={t('common.copy')} plain act={async () => act()} />
}

/** One rule in one sentence. Its row says it all, so here is only what can be done with it. */
function InRule({ ctx, x, rule, why }: { ctx: Ctx; x: Skill; rule: Note; why?: Why }) {
  const { t, fmt } = useI18n()
  const { has, clients: from } = x,
    says = [
      has && rule.auto && 'overview.wentAlone',
      has ? 'overview.ruleGoes' : x.state !== 'same' && 'overview.ruleWill',
    ] as const
  const say = (action: 'adopt' | 'dismiss' | 'revoke') => () =>
    ctx.send({ op: 'review', key: rule.id, action })
  return (
    <div className="whMore">
      <small>
        {[
          ...from.map((c) => names[c]),
          ...says.flatMap((k) => (k ? [t(k)] : [])),
          ...(has && x.at ? [t('overview.published', { time: fmt.moment(x.at) })] : []),
        ].join(' · ')}
      </small>
      {why && (
        <p>
          {why === 'full' ? (
            t('overview.fullWhy', { count: maxOwnRules })
          ) : (
            <RuleText text={t('overview.oppositeWhy', { rule: why.rule })} />
          )}
        </p>
      )}
      <div className="whActs">
        {x.state === 'same' && (
          <Quick
            icon={Upload}
            name={t(why === 'full' ? 'overview.publish' : 'overview.publishInstead')}
            act={say('adopt')}
          />
        )}
        {!has && <Quick icon={X} name={t('common.dismiss')} act={say('dismiss')} />}
        <CopyIt act={() => ctx.copy(rule.text)} />
        {has && <Remove name={t('common.remove')} act={say('revoke')} />}
      </div>
    </div>
  )
}

/** The commands to run after a change, each with how often it has passed. */
function InChecks({ ctx, checks }: { ctx: Ctx; checks: Check[] }) {
  const { t } = useI18n()
  return (
    <div className="whMore">
      <div className="nodeLines whChecks">
        {checks.map((c) => (
          <div key={c.id} className="nodeLine isFact">
            <SquareTerminal />
            <span className="cut">
              <code>{c.command}</code>
            </span>
            <em>{t('map.passFail', { passes: c.passes, fails: c.fails })}</em>
          </div>
        ))}
      </div>
      <div className="whActs">
        <Quick
          icon={Copy}
          name={t('overview.copyAll')}
          act={async () => ctx.copy(checks.map((c) => c.command).join('\n'))}
        />
      </div>
    </div>
  )
}

/** The rules of a skill without its title and its marks. */
const linesOf = (body: string) =>
  body
    .split('\n')
    .filter((x) => x.trim() && !/^(#|---|<!--|_)/.test(x))
    .map((x) => x.replace(/^\s*(?:[-*]|\d+\.)\s+/, ''))

/** What its test has shown, what it says, and everything that can be done with it. */
function InText({ ctx, tests, test, w }: Shared & { w: Way }) {
  const { t, fmt } = useI18n()
  const { send, working } = ctx
  const body = w.skill?.body ?? w.grown?.s.body,
    kit = w.grown?.kit?.id,
    proof = (w.grown?.s ?? w.skill)?.proof
  const dates = [
    proof && t('way.written', { time: fmt.moment(proof.at) }),
    w.grown &&
      proof?.appliedAt &&
      t(w.grown.s.auto ? 'overview.publishedAlone' : 'overview.published', {
        time: fmt.moment(proof.appliedAt),
      }),
  ].filter(Boolean)
  return (
    <div className="whMore">
      {w.before !== undefined && w.after !== undefined && w.state !== 'testing' && (
        <div className="whProof">
          <small>{t(w.state === 'same' ? 'way.leftWhy' : 'overview.proof')}</small>
          {(['before', 'after'] as const).map((side) => (
            <span key={side} data-side={side}>
              {t(`overview.${side}`)}
              <i>
                <b style={{ width: percent(w[side]!) + '%' }} />
              </i>
              <em>{percent(w[side]!)}%</em>
            </span>
          ))}
        </div>
      )}
      {body ? (
        <Scroll>
          <ul className="whSays">
            {linesOf(body).map((x, i) => (
              <li key={i}>
                <RuleText text={x} />
              </li>
            ))}
          </ul>
        </Scroll>
      ) : (
        <p>{t('way.fromSessions')}</p>
      )}
      {dates.length > 0 && <small>{dates.join(' · ')}</small>}
      <div className="whActs">
        {!canTest(w) && !w.soon && kit && w.before === undefined && w.state !== 'testing' && (
          <Quick icon={FlaskConical} name={t('way.testIt')} disabled={working} act={() => test([kit])} />
        )}
        {canTest(w) && !w.trial && (
          <Quick
            icon={Upload}
            name={t('overview.publish')}
            tip={t('overview.addUntested')}
            disabled={working || !tests.fits([w])}
            act={() => tests.add(w)}
          />
        )}
        {(asks(w) || w.state === 'line') && !w.grown && (
          <Quick icon={X} name={t('common.dismiss')} disabled={working} act={() => tests.dismiss(w)} />
        )}
        {w.state === 'testing' && tests.run?.byHand && (
          <Quick icon={Square} name={t('tidy.stop')} act={() => tests.stop()} />
        )}
        {body && <CopyIt act={() => ctx.copy(body)} />}
        {w.grown && (
          <Remove
            name={t('common.remove')}
            act={() => send({ op: 'removeSkill', name: w.grown!.s.name })}
          />
        )}
      </div>
    </div>
  )
}

/** The way that every skill goes, and the two places where the first one can come from. */
function NoSkills({ ctx, folds, port }: Shared) {
  const { t } = useI18n()
  /** Somebody has looked in the sessions, and there was nothing. */
  const [looked, look] = useState(false)
  return (
    <div className="nodePart whNone" {...port('skills', 'agent~')}>
      <b>
        {(['way.draft', 'way.test', 'way.added'] as const).map((word) => (
          <span key={word}>{t(word)}</span>
        ))}
      </b>
      <small>
        {t(
          ctx.firstRead
            ? 'overview.readingFirst'
            : looked
              ? 'overview.nothingFound'
              : 'overview.noSkillsYet',
        )}
      </small>
      <div className="whActs">
        <Quick
          icon={FileSearch}
          name={t('way.find')}
          busy={ctx.doing === 'quickLearn' || ctx.firstRead}
          disabled={ctx.working}
          act={async () => {
            const done = await ctx.send({ op: 'quickLearn' })
            look(done)
            return done
          }}
        />
        <Quick
          icon={Plus}
          name={t('grown.addDocuments')}
          disabled={ctx.working}
          act={() => folds.show(['documents', 'in-add'])}
        />
      </div>
    </div>
  )
}

/** The head of the node: how many the project has, and one button for all that can go a step further. */
export function SkillsHead({ ctx, alone: { on }, whole: { ways, skills }, tests, test }: Shared) {
  const { t } = useI18n()
  const { working, send } = ctx
  const drafts = tests.run ? [] : ways.filter(canTest),
    rules = skills.flatMap((x) => (x.kind === 'rule' && x.state === 'ready' ? [x.rule] : [])),
    ids = ways.flatMap((w) =>
      w.state === 'added' && w.before === undefined && !w.soon ? (w.grown?.kit?.id ?? []) : [],
    ),
    has = skills.filter((x) => x.has).length
  async function publish() {
    for (const { id } of rules)
      if (!(await send({ op: 'review', key: id, action: 'adopt' }))) return false
    return true
  }
  return (
    <>
      <Sprout />
      <strong>{t('app.page_grown')}</strong>
      <em>
        <b>{has}</b>
        <span className="whWord">{t('overview.skillsWord', { count: has })}</span>
      </em>
      {/* A single draft has its button in its own row. */}
      {drafts.length > 1 ? (
        <Quick
          icon={FlaskConical}
          as="asks"
          name={t('overview.testCount', { count: drafts.length })}
          tip={tests.hint(drafts[0]!)}
          disabled={working || !tests.can(drafts)}
          act={() => tests.start(drafts)}
        />
      ) : ids.length ? (
        <Quick
          icon={FlaskConical}
          name={t('overview.testCount', { count: ids.length })}
          tip={t('grown.untestedHint')}
          disabled={working}
          act={() => test(ids)}
        />
      ) : (
        // One that learns by itself looks for them after each session.
        !on.sessions &&
        skills.length > 0 &&
        !ways.length && (
          <Quick
            icon={FileSearch}
            name={t('way.find')}
            busy={ctx.doing === 'quickLearn'}
            disabled={working}
            act={() => send({ op: 'quickLearn' })}
          />
        )
      )}
      {rules.length > 1 && (
        <Quick
          icon={Upload}
          as="asks"
          name={t('overview.publishCount', { count: rules.length })}
          disabled={working}
          act={publish}
        />
      )}
    </>
  )
}
