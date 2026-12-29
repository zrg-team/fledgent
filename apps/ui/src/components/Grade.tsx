import { lowGrades, type Grade as Letter } from '@fledgent/contracts'
import { useI18n } from '../i18n/I18nProvider'
import { ShelfMark } from './shelf/ShelfMark'

/** The letter that the checks of a skill add up to. */
export function Grade({ grade, score }: { grade: Letter; score?: number }) {
  const { t } = useI18n()
  return (
    <ShelfMark
      tone={lowGrades.includes(grade) ? 'warn' : grade === 'C' ? undefined : 'good'}
      label={
        score === undefined ? t('skills.grade', { grade }) : t('skills.gradeScore', { grade, score })
      }
    >
      {grade}
    </ShelfMark>
  )
}
