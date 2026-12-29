import type { MarketNote, MarketSkill } from '@fledgent/contracts'
import { BadgeCheck, Check, Download, Star, TrendingUp } from 'lucide-react'
import { Chip } from '../../components/Chip'
import { Grade } from '../../components/Grade'
import { ShelfCard } from '../../components/shelf/ShelfCard'
import { ShelfMark } from '../../components/shelf/ShelfMark'
import { useI18n } from '../../i18n/I18nProvider'
import { topicIcons } from '../../lib/kit'
import { Trend } from './Trend'

export function SkillCard({
  s,
  note,
  installed,
  installing,
  blocked,
  on,
  open,
  install,
}: {
  s: MarketSkill
  /** Undefined while it is on its way, null when the skill could not be read. */
  note?: MarketNote | null
  installed: boolean
  installing: boolean
  blocked: boolean
  /** Its details are open. */
  on: boolean
  open: () => void
  install: () => void
}) {
  const { t, fmt } = useI18n()
  const about = note?.description || s.description
  return (
    <ShelfCard
      mark={<ShelfMark icon={topicIcons[s.topic]} tone={installed ? 'good' : undefined} />}
      name={s.name}
      by={s.source}
      grade={note && <Grade grade={note.grade} score={note.score} />}
      about={about || t(note === null ? 'skills.noDescription' : 'skills.gradeWait')}
      waiting={!about && note !== null}
      chips={
        <>
          <Chip>{t(`skills.topic_${s.topic}`)}</Chip>
          {(s.official || s.verified) && (
            <Chip tone="good">
              <BadgeCheck />
              {t(s.official ? 'skills.official' : 'skills.verified')}
            </Chip>
          )}
          {s.fits && <Chip tone="good">{t('skills.fits', { part: s.fits })}</Chip>}
        </>
      }
      trend={s.weekly && <Trend weekly={s.weekly} label={s.name} />}
      facts={
        <>
          {s.installs !== undefined && (
            <span title={t('skills.installs')}>
              <Download />
              {fmt.compact(s.installs)}
            </span>
          )}
          {!!s.growth && s.growth > 0 && (
            <span title={t('skills.growthUp', { percent: '+' + fmt.percent(s.growth) })}>
              <TrendingUp />+{fmt.percent(s.growth)}
            </span>
          )}
          {s.rating !== undefined && (
            <span title={t('skills.rating', { rating: fmt.number(s.rating) })}>
              <Star />
              {fmt.number(s.rating)}
            </span>
          )}
          {note && (
            <span title={t('skills.costHint')}>
              {t('skills.cost')} {fmt.number(note.tokens)}
            </span>
          )}
        </>
      }
      action={
        installed ? (
          <span className="isThere">
            <Check />
            {t('skills.isInstalled')}
          </span>
        ) : (
          <button
            className="btn small"
            aria-label={t('skills.installNamed', { name: s.name })}
            disabled={installing || blocked}
            onClick={install}
          >
            <Download />
            {t(installing ? 'skills.installing' : 'skills.install')}
          </button>
        )
      }
      on={on}
      open={open}
    />
  )
}
