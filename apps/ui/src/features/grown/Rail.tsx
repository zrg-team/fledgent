import {
  Check,
  Clock,
  FilePenLine,
  FlaskConical,
  Minus,
  Play,
  RotateCcw,
  TriangleAlert,
  Upload,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import type { Skill } from './growing'
import { stageOf, stages, type Stage, type Way, type WayState } from './ways'

export const stageIcons: Record<Stage, LucideIcon> = {
  draft: FilePenLine,
  test: FlaskConical,
  added: Check,
}
export const percent = (n: number) => Math.round(n * 100)

/** How much of a test is done. */
export function Ring({ step, steps }: { step: number; steps: number }) {
  const around = 2 * Math.PI * 6
  return (
    <svg className="ring" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6" />
      <circle
        cx="8"
        cy="8"
        r="6"
        style={{ strokeDasharray: `${(steps ? step / steps : 0) * around} ${around}` }}
      />
    </svg>
  )
}

/** Where something is now. With an `id` it glides along its line to the next stop. */
export function Pill({
  id,
  tone,
  mark,
  children,
}: {
  /** The same at every stop. */
  id?: string
  /** It waits for the user, a client works on it, it came to a good end, or it goes no further. */
  tone?: 'ask' | 'live' | 'good' | 'off'
  mark: ReactNode
  children: ReactNode
}) {
  return (
    <span className="pill" data-tone={tone} data-glide={id && 'pill ' + id}>
      {mark}
      <span>{children}</span>
    </span>
  )
}

/** The state of a skill in a word or two. */
export function StatePill({
  w,
  id,
}: {
  w: Pick<Way, 'state' | 'step' | 'steps' | 'before' | 'after' | 'trial' | 'held'>
  id?: string
}) {
  const { t } = useI18n()
  if (w.held)
    return (
      <Pill id={id} tone="ask" mark={<Clock />}>
        {t('way.waitsForOk')}
      </Pill>
    )
  switch (w.state) {
    case 'asks':
    case 'line':
      return (
        <Pill id={id} tone={w.state === 'asks' ? 'ask' : undefined} mark={<FilePenLine />}>
          {t('way.draft')}
        </Pill>
      )
    case 'testing':
      return (
        <Pill id={id} tone="live" mark={<Ring step={w.step} steps={w.steps} />}>
          <i>{t('way.test')} </i>
          {/* A test from sessions finds out on the way how many answers it needs. */}
          {w.trial ? w.step : `${w.step}/${w.steps}`}
        </Pill>
      )
    case 'added':
      return (
        <Pill id={id} tone="good" mark={<Check />}>
          {t('way.added')}
        </Pill>
      )
    case 'ready':
      return (
        <Pill id={id} tone="ask" mark={w.before === undefined ? <FilePenLine /> : <Check />}>
          {w.before === undefined ? (
            t('way.draft')
          ) : (
            <Change before={w.before} after={w.after ?? w.before} />
          )}
        </Pill>
      )
    case 'old':
      return (
        <Pill id={id} tone="ask" mark={<TriangleAlert />}>
          {t('studio.outdated')}
        </Pill>
      )
    case 'same':
      return (
        <Pill id={id} tone="off" mark={<Minus />}>
          {t('review.state_same')}
        </Pill>
      )
    case 'failed':
      return (
        <Pill id={id} tone="ask" mark={<TriangleAlert />}>
          {t('review.state_failed')}
        </Pill>
      )
  }
}

/** `done` was passed, `ahead` comes, and `never` will not be reached. */
type At = 'done' | 'now' | 'ahead' | 'never'
/** One stop on a line. Without children it is a dot. */
export function Stop({ at, children, below }: { at: At; children?: ReactNode; below?: ReactNode }) {
  return (
    <span className="stop" data-at={at}>
      {children ?? <i className="spot" />}
      {below && <small>{below}</small>}
    </span>
  )
}

/** Right answers without and with a skill. */
export function Change({ before, after }: { before: number; after: number }) {
  return (
    <>
      {percent(before)} → <b data-good={after > before || undefined}>{percent(after)}%</b>
    </>
  )
}

/** What a click on the next stop does, and in a few words what that takes. */
export type Act = { run: () => void; tip?: string }

function NextStep({ icon, name, of, act }: { icon: ReactNode; name: string; of: string; act: Act }) {
  return (
    <button className="nextStep" aria-label={name + ' · ' + of} data-tip={act.tip} onClick={act.run}>
      {icon}
      <span>{name}</span>
    </button>
  )
}

/**
 * The way of a skill as a line with three stops, each below its name in the head of the card. What was
 * passed says what came of it, and the next stop has what can be done now.
 */
export function Rail({ w, act }: { w: Way; act?: Act }) {
  const { t } = useI18n()
  const at = stages.indexOf(stageOf(w))
  const tested = w.before !== undefined && w.after !== undefined
  const next = (icon: ReactNode, name: string) =>
    act && <NextStep icon={icon} name={name} of={w.label} act={act} />
  const now = (
    <Stop key="now" at="now">
      <StatePill w={w} id={w.key} />
    </Stop>
  )
  const draft =
    at > 0 ? (
      <Stop at="done" below={t(w.file ? 'common.lines' : 'common.sessions', { count: w.count })} />
    ) : (
      now
    )
  const testing =
    at === 1 ? (
      now
    ) : at === 0 ? (
      // One about a topic of a document has no test.
      <Stop
        at="ahead"
        below={w.state === 'line' ? t('way.inLine') : w.state === 'ready' && t('way.untested')}
      >
        {w.state === 'asks' ? next(<Play />, t('way.testNow')) : undefined}
      </Stop>
    ) : tested ? (
      <Stop at="done" below={<Change before={w.before!} after={w.after!} />} />
    ) : (
      <Stop at="done" below={t(w.soon ? 'way.soon' : 'way.untested')}>
        <i className="spot" data-empty />
      </Stop>
    )
  const added =
    at === 2 ? (
      now
    ) : w.state === 'same' ? (
      <Stop at="never">
        <em>{t('way.leftOut')}</em>
      </Stop>
    ) : (
      <Stop at="ahead">
        {w.state === 'failed'
          ? next(<RotateCcw />, t('way.tryAgain'))
          : w.state === 'ready'
            ? next(<Upload />, t('overview.publish'))
            : undefined}
      </Stop>
    )
  return (
    <span className="rail" data-s={w.state}>
      {draft}
      {testing}
      {added}
    </span>
  )
}

/** The same line for a skill that every session starts with. There is no choice in it to test. */
export function PlainRail({ x, act }: { x: Skill; act?: Act }) {
  const { t } = useI18n()
  const { state } = x,
    why = x.kind === 'rule' && x.why
  const last =
    state === 'added' ? (
      <Stop at="now">
        <Pill id={x.key} tone="good" mark={<Check />}>
          {t('way.added')}
        </Pill>
      </Stop>
    ) : state === 'same' ? (
      <Stop at="never" below={why && t(why === 'full' ? 'overview.full' : 'overview.opposite')}>
        <em>{t('way.leftOut')}</em>
      </Stop>
    ) : (
      <Stop at="ahead" below={state === 'line' && t('overview.publishedSoon')}>
        {act && <NextStep icon={<Upload />} name={t('overview.publish')} of={x.name} act={act} />}
      </Stop>
    )
  return (
    <span className="rail" data-s={state}>
      {state === 'added' || state === 'same' ? (
        <Stop at="done" below={x.sessions > 0 && t('common.sessions', { count: x.sessions })} />
      ) : (
        <Stop at="now">
          <Pill id={x.key} tone={state === 'ready' ? 'ask' : undefined} mark={<FilePenLine />}>
            {t('way.draft')}
          </Pill>
        </Stop>
      )}
      <Stop
        at={state === 'added' || state === 'same' ? 'done' : 'ahead'}
        below={x.has && t('overview.everySession')}
      />
      {last}
    </span>
  )
}

/** One small mark for each skill of a source, in the state it is in. */
export function Pips({ ways }: { ways: { key: string; state: WayState }[] }) {
  return (
    <span className="pips" aria-hidden="true">
      {ways.map((w) => (
        <i key={w.key} data-s={w.state} />
      ))}
    </span>
  )
}
