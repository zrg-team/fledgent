import { maxOwnSkills, skillSet } from '@fledgent/contracts'
import { BookOpen, Braces, ChevronRight, FlaskConical, Plus } from 'lucide-react'
import { memo } from 'react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { learnsAlone } from '../../lib/evaluation'
import { AgentAvatar } from '../agents/AgentAvatars'
import { Advanced } from '../grow/Advanced'
import type { Skill } from './growing'
import { better, type Grown } from './model'

/** Where every way ends: the project with its skills. */
export const AgentNode = memo(function AgentNode({
  ctx,
  all,
  skills,
  fresh,
  port,
  test,
}: {
  ctx: Ctx
  all: Grown[]
  skills: Skill[]
  /** A skill has arrived just now. */
  fresh: boolean
  port: Port
  test: (ids: string[]) => void
}) {
  const { t, fmt } = useI18n()
  const { a, go, copy, working } = ctx
  const alone = learnsAlone(a)
  const ids = all.flatMap((g) => g.kit?.id ?? []),
    used = all.reduce((n, g) => n + g.used, 0),
    help = all.filter(better).length,
    has = skills.filter((x) => x.has).length
  const byHand = (
    <>
      {!!ids.length && (
        <button className="btn ghost small" disabled={working} onClick={() => test(ids)}>
          <FlaskConical />
          <span className="cut">{t('grown.testAll')}</span>
          <ChevronRight className="onlyWide" />
        </button>
      )}
      {/* One at a time: while a skill is being made from sessions, its row leads there. */}
      {!a.trial && (
        <button className="btn ghost small" onClick={() => go('studio')}>
          <Plus />
          <span className="cut">{t('common.createSkill')}</span>
          <ChevronRight className="onlyWide" />
        </button>
      )}
    </>
  )
  return (
    <div className="nodeStack" data-move="agent">
      <div className="node hub" data-pop={fresh || undefined} {...port('agent')}>
        <span className="hubRing">
          <Places
            added={all.length}
            testing={skills.filter((x) => !x.has && x.state === 'testing').length}
          />
          <AgentAvatar id={a.id} />
        </span>
        <b>{a.name}</b>
        <strong key={has}>{fmt.number(has)}</strong>
        <small>{t('overview.skillsWord', { count: has })}</small>
        {!!all.length && (
          <span className="hubFacts">
            {!!help && <small>{t('grown.helpCount', { count: help })}</small>}
            <small>{used ? t('way.used', { count: used }) : t('way.unused')}</small>
          </span>
        )}
      </div>
      <div className="nodeLinks">
        <button className="btn ghost small" onClick={() => go('library')}>
          <BookOpen />
          <span className="cut">{t('map.viewProfile')}</span>
          <ChevronRight className="onlyWide" />
        </button>
        {!!all.length && (
          <button
            className="btn ghost small"
            onClick={() => copy(JSON.stringify(skillSet(a.policy.skills ?? []), null, 2))}
          >
            <Braces />
            <span className="cut">{t('grown.copyAll')}</span>
          </button>
        )}
        {alone ? <Advanced>{byHand}</Advanced> : byHand}
      </div>
    </div>
  )
})

/** Show the first twelve places, then make room for every additional skill. */
function Places({ added, testing }: { added: number; testing: number }) {
  const at = (angle: number) =>
    `${(48 + 43 * Math.sin(angle)).toFixed(2)} ${(48 - 43 * Math.cos(angle)).toFixed(2)}`
  const count = Math.max(maxOwnSkills, added + testing)
  const part = (2 * Math.PI) / count
  const gap = part * 0.17
  return (
    <svg data-dense={count > 20 || undefined} viewBox="0 0 96 96" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <path
          key={i}
          data-s={i < added ? 'added' : i < added + testing ? 'testing' : undefined}
          d={`M${at(i * part + gap)}A43 43 0 0 1 ${at((i + 1) * part - gap)}`}
        />
      ))}
    </svg>
  )
}
