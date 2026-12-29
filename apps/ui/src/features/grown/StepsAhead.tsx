import { useI18n } from '../../i18n/I18nProvider'
import { stageIcons } from './Rail'
import { stages } from './ways'

/** Before there is a skill: what will happen to each of them, from the left to the right. */
export function StepsAhead() {
  const { t } = useI18n()
  return (
    <ol className="stepsAhead" aria-label={t('way.label')}>
      {stages.map((stage) => {
        const Icon = stageIcons[stage]
        return (
          <li key={stage}>
            <span className="tile">
              <Icon />
            </span>
            <b>{t(`way.${stage}`)}</b>
            <small>{t(`way.tell_${stage}`)}</small>
          </li>
        )
      })}
    </ol>
  )
}
