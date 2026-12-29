import type { en } from './locales/en'

/** English is the reference catalog. Every other language is checked against its shape. */
export type Messages = (typeof en)['messages']
export type Namespace = keyof Messages

/** Plural forms. Languages without a plural can use a plain string instead. */
export type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }

/** A translated namespace: a missing or misspelled key is a type error. */
export type Translated<N extends Namespace> = {
  readonly [K in keyof Messages[N]]: Messages[N][K] extends string ? string : string | Forms
}

export type LocaleMeta = {
  /** Name shown in the language menu, written in that language. */
  name: string
  /** BCP 47 tag used for numbers, dates and plurals. */
  tag: string
  /** The tag for lists, where it is another one. */
  lists?: string
  dateTime: Intl.DateTimeFormatOptions
  day: Intl.DateTimeFormatOptions
}

type Names<S> = S extends `${string}{${infer N}}${infer Rest}` ? N | Names<Rest> : never
type ParamNames<V> = V extends string
  ? Names<V>
  : V extends { other: infer Other }
    ? 'count' | Names<Other>
    : never
export type Params = Record<string, string | number>
/** Placeholders such as {name} become required, typed parameters. */
export type ArgsFor<V> = [ParamNames<V>] extends [never]
  ? []
  : [params: Record<ParamNames<V>, string | number>]
