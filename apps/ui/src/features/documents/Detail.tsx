import { translateText } from '@fledgent/i18n'
import { ArrowRight, Check, FileText, X } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { Chip } from '../../components/Chip'
import { Compare } from '../../components/Compare'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Standing } from '../../components/details/Standing'
import { Lesson } from '../../components/Lesson'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import type { Row } from '../../lib/newSkills'
import { sourceLines } from '../../lib/skills'
import { Advanced } from '../grow/Advanced'

const tones = { testing: 'good', added: 'good', failed: 'warn' } as const

/** One new skill: what its test showed, what it says, and where that comes from. */
export function Detail({ ctx, row, auto }: { ctx: Ctx; row: Row; auto: boolean }) {
  const { t } = useI18n()
  const { a, send } = ctx
  const { skill, state, before, after } = row
  const client = a.evaluation?.documents?.client ?? ctx.client
  // The way for a skill whose test did not show a gain. Before that, the test comes first.
  const decided = state === 'same' || state === 'failed'
  const decide = (accept: boolean) => () => void send({ op: 'documentDraft', names: [row.name], accept })
  const actions = row.draft && state !== 'testing' && state !== 'waiting' && (
    <div className="detailsActs">
      {decided && (
        <button className="btn" onClick={decide(true)}>
          <Check />
          {t('review.addAnyway')}
        </button>
      )}
      <button className="btn" onClick={decide(false)}>
        <X />
        {t('common.dismiss')}
      </button>
    </div>
  )
  return (
    <>
      <DetailsTitle
        kind={row.file + ' · ' + t('documents.fromLines', { lines: sourceLines(skill) })}
        mark={
          <span className="tile">
            <FileText />
          </span>
        }
      >
        {row.label}
      </DetailsTitle>
      {row.update && <Chip>{t('documents.update')}</Chip>}
      <div className="grownScore" aria-live="polite">
        <Standing
          tone={tones[state as keyof typeof tones]}
          word={
            state === 'testing'
              ? t('review.state_testing', { step: row.step, steps: row.steps })
              : t(`review.state_${state}`)
          }
        >
          {state === 'testing'
            ? t('review.testingHint', { client: names[client] })
            : t(`review.${state}Hint`)}
          {row.problem && ' ' + translateText(row.problem, t)}
        </Standing>
        {before !== undefined && after !== undefined && <Compare before={before} after={after} />}
      </div>
      {!auto && actions}
      <Lesson s={skill} />
      {state === 'added' && (
        <button className="link" onClick={() => ctx.openGrown(skill)}>
          {t('studio.viewSkill')} <ArrowRight />
        </button>
      )}
      {auto && actions && <Advanced>{actions}</Advanced>}
    </>
  )
}
