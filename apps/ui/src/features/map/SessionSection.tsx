import type { Note } from '@fledgent/contracts'
import { ArrowRight, MessagesSquare, Zap } from 'lucide-react'
import { Readiness } from '../../components/Readiness'
import { SessionCount } from '../../components/SessionCount'
import { useI18n } from '../../i18n/I18nProvider'
import { total } from '../../lib/agent'
import { needsUser } from '../../lib/evaluation'
import { AutoCheck } from '../grow/AutoCheck'
import { Conventions } from './Conventions'
import type { SectionProps } from './GrowCard'
import { Section } from './Section'
import { DraftRow, SkillRows } from './SkillRows'

/** What the sessions have already taught the agent, and how it makes a skill of them. */
export function SessionSection({
  ctx,
  list,
  expanded,
  open,
  toggle,
  port,
  lineage,
  inspect,
}: SectionProps & { inspect: (n: Note) => void }) {
  const { t } = useI18n()
  const { a, go, send, working, doing, firstRead } = ctx
  const waits = needsUser(a) && a.trial?.mode === 'sleep',
    toReview = a.pending.length
  const { rules } = a.policy
  // What waits for the user stands there alone. With the rest before it, it would be cut off.
  const state = firstRead
    ? t('map.learnReading')
    : waits
      ? t('map.draftForYou')
      : toReview
        ? t('grown.toReview', { count: toReview })
        : [
            list.length && t('map.skillCount', { count: list.length }),
            rules.length && t('grown.rules', { count: rules.length }),
          ]
            .filter(Boolean)
            .join(' · ') || t(total(a) ? 'grown.taughtNothing' : 'map.learnFirst')
  const button = (
    <span className="nodeActions">
      {a.trial ? (
        <button className="btn small primary" onClick={() => go('studio')}>
          {t('common.viewDraft')}
          <ArrowRight />
        </button>
      ) : (
        <button
          className="btn small primary"
          disabled={working}
          onClick={() => send({ op: 'quickLearn' })}
        >
          <Zap />
          {t(doing === 'quickLearn' ? 'map.learnRunning' : 'map.learnNow')}
        </button>
      )}
    </span>
  )
  const learnt = !!list.length || !!rules.length
  return (
    <Section
      icon={MessagesSquare}
      title={t('grown.sessions')}
      count={<SessionCount count={total(a)} reading={firstRead} short />}
      auto={!!a.grow?.sessions}
      state={state}
      asks={!firstRead && (waits || toReview > 0)}
      open={open}
      toggle={toggle}
      port={port('learn', learnt ? 'agent' : 'agent~')}
    >
      {firstRead ? (
        <small>{t('map.learnReading')}</small>
      ) : (
        <>
          <SkillRows ctx={ctx} list={list} expanded={expanded} port={port} lineage={lineage} />
          {a.trial?.mode === 'sleep' && <DraftRow ctx={ctx} port={port} />}
          {!total(a) && <small>{t('map.learnFirst')}</small>}
          <Conventions ctx={ctx} expanded={expanded} inspect={inspect} />
          {!a.trial && <Readiness a={a} />}
        </>
      )}
      {waits && button}
      <AutoCheck ctx={ctx} from="sessions" manual={!waits && button} />
    </Section>
  )
}
