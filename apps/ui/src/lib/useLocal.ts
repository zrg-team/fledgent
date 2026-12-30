import { useMemo } from 'react'
import { localizeSample } from '../demo/localize'
import { useI18n } from '../i18n/I18nProvider'
import { demo } from '../services/api'
import { useShared } from './useSteady'

/** Fills in the texts of sample data that does not come with the snapshot. */
export function useLocal<T>(value: T): T {
  const { t } = useI18n()
  return useShared(useMemo(() => (demo ? localizeSample(value, t) : value), [value, t]))
}
