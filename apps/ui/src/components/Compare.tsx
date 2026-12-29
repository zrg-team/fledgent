import { useI18n } from '../i18n/I18nProvider'
import { Meter } from './Meter'

/** How well something went without and with a skill, each as a share from 0 to 1. */
export function Compare({ before, after }: { before: number; after: number }) {
  const { t } = useI18n()
  return (
    <dl>
      {(['without', 'with'] as const).map((side) => {
        const value = side === 'with' ? after : before
        return (
          <div key={side} data-side={side}>
            <dt>{t(`grown.${side}`)}</dt>
            <dd>
              <Meter value={value} />
              <b>{Math.round(value * 100)}%</b>
            </dd>
          </div>
        )
      })}
    </dl>
  )
}
