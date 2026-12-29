import { Choices } from '../../components/Choices'
import { useI18n } from '../../i18n/I18nProvider'

/** In days. 0 is everything there is. */
const periods = [7, 14, 30, 0]

/** The time that the whole page is about. */
export function Period({ chosen, choose }: { chosen: number; choose: (days: number) => void }) {
  const { t } = useI18n()
  return (
    <Choices
      label={t('costs.period')}
      items={periods.map((id) => ({
        id,
        name: id ? t('costs.days', { count: id }) : t('costs.allTime'),
      }))}
      chosen={chosen}
      choose={choose}
    />
  )
}
