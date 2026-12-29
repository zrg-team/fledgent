import type { Translator } from '@fledgent/i18n'

/** A length of time in its two largest units, such as "4m 12s". */
export function elapsed(t: Translator, ms: number) {
  const all = Math.max(0, Math.round(ms / 1000))
  const d = Math.floor(all / 86400),
    h = Math.floor(all / 3600) % 24,
    m = Math.floor(all / 60) % 60,
    s = all % 60
  if (d) return t('running.daysHours', { d, h })
  if (h) return t('running.hoursMinutes', { h, m })
  if (m) return t('running.minutesSeconds', { m, s })
  return t('running.seconds', { s })
}

/** The same only in its largest unit, such as "4m". It is enough where a list is only looked over. */
export function roughly(t: Translator, ms: number) {
  const m = Math.floor(Math.max(0, ms) / 60000)
  if (m < 1) return t('running.justNow')
  if (m < 60) return t('running.minutesOnly', { m })
  if (m < 1440) return t('running.hoursOnly', { h: Math.floor(m / 60) })
  return t('running.daysOnly', { d: Math.floor(m / 1440) })
}
