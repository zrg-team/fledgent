import type { Translator } from '@fledgent/i18n'

/** Sample records hold {{demo.key}} tokens. Fill them in so the sample follows the language. */
export function localizeSample<T>(value: T, t: Translator): T
export function localizeSample(value: unknown, t: Translator): unknown {
  if (typeof value === 'string')
    return value.replace(/\{\{([\w.]+)\}\}/g, (token, key: string) => t.maybe(key) ?? token)
  if (Array.isArray(value)) return value.map((item) => localizeSample(item, t))
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, localizeSample(v, t)]))
  return value
}
