import { catalogs } from './catalogs'
import { interpolate } from './interpolate'
import { fallback, languages, type Locale } from './locale'
import type { ArgsFor, Forms, Messages, Namespace, Params } from './types'

export type Key = { [N in Namespace]: `${N}.${keyof Messages[N] & string}` }[Namespace]
type Value<K> = K extends `${infer N extends Namespace}.${infer Name}`
  ? Name extends keyof Messages[N]
    ? Messages[N][Name]
    : never
  : never

function find(locale: Locale, key: string): string | Forms | undefined {
  const dot = key.indexOf('.')
  // In the browser, a language that is not in use is not there.
  const messages: Record<string, Record<string, string | Forms>> | undefined = catalogs[locale]?.messages
  if (!messages) return undefined
  const [group, name] = [key.slice(0, dot), key.slice(dot + 1)]
  if (!Object.hasOwn(messages, group) || !Object.hasOwn(messages[group], name)) return undefined
  return messages[group][name]
}

export function createTranslator(locale: Locale) {
  const { tag } = languages[locale]
  // The first one of each makes the browser read its rules, which the first picture can do without.
  let plural: Intl.PluralRules | undefined, number: Intl.NumberFormat | undefined
  const form = (n: number) => (plural ??= new Intl.PluralRules(tag)).select(n)
  const count = (n: number) => (number ??= new Intl.NumberFormat(tag)).format(n)
  /** For keys built at runtime. Returns undefined when the key does not exist. */
  function maybe(key: string, params?: Params) {
    const entry = find(locale, key) ?? find(fallback, key)
    if (entry === undefined) return undefined
    const text = typeof entry === 'string' ? entry : (entry[form(Number(params?.count))] ?? entry.other)
    return interpolate(text, params, count)
  }
  function t<K extends Key>(key: K, ...[params]: ArgsFor<Value<K>>): string {
    return maybe(key, params) ?? key
  }
  return Object.assign(t, { maybe })
}
export type Translator = ReturnType<typeof createTranslator>
