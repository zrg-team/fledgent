import { Check, FilePenLine, FlaskConical } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'

/** The way of every new skill, with how many have come how far. */
export function SkillPath({
  drafted,
  tested,
  added,
}: {
  drafted: number
  tested: number
  added: number
}) {
  const { t, fmt } = useI18n()
  const steps = [
    { icon: <FilePenLine />, name: t('review.pathDrafted'), value: fmt.number(drafted) },
    {
      icon: <FlaskConical />,
      name: t('review.pathTested'),
      value: t('review.tested', { done: tested, total: drafted }),
    },
    { icon: <Check />, name: t('review.pathAdded'), value: fmt.number(added) },
  ]
  return (
    <ol className="reviewPath" aria-label={t('review.path')}>
      {steps.map(({ icon, name, value }) => (
        <li key={name}>
          <span className="tile">{icon}</span>
          <span>
            <b>{value}</b>
            <small>{name}</small>
          </span>
        </li>
      ))}
    </ol>
  )
}
