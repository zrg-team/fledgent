import { interpolate } from './interpolate'
import { errors as standard } from './locales/en/errors'
import { errors as earlier } from './locales/vi/errors'
import type { ArgsFor, Forms, Messages, Params } from './types'
import type { Translator } from './translate'

export type MessageCode = keyof Messages['errors']
/** A message the interface can translate. `text` is the English one, for whoever does not know the code. */
export type Message = { code: string; params?: Params; text: string }
/** Plain strings are kept for records saved by earlier versions and for system errors. */
export type Text = string | Message

export function isMessageCode(value: unknown): value is MessageCode {
  return typeof value === 'string' && Object.hasOwn(standard, value)
}

function build(code: MessageCode, params?: Params): Message {
  const entry = (standard as Record<MessageCode, string | Forms>)[code]
  const text = interpolate(typeof entry === 'string' ? entry : entry.other, params)
  return params ? { code, params, text } : { code, text }
}
export function message<C extends MessageCode>(
  code: C,
  ...[params]: ArgsFor<Messages['errors'][C]>
): Message {
  return build(code, params)
}

/** The code of a text that a program of its own has saved, if it is one of ours. Old ones are Vietnamese. */
export const codeOf = (text: unknown) =>
  [standard, earlier].flatMap((texts) => Object.entries(texts)).find(([, known]) => known === text)?.[0]

/** Codes from outside TypeScript, such as the Python engine. Unknown text is passed through. */
export function fromCode(value: string, params?: Params): Text {
  return isMessageCode(value) ? build(value, params) : value
}

/** An error that keeps the message the interface can translate. */
export class MessageError extends Error {
  constructor(readonly detail: Text) {
    super(textOf(detail))
    this.name = 'MessageError'
  }
}
/** An expected failure, identified by a code instead of by its wording. */
export class AppError<C extends MessageCode = MessageCode> extends MessageError {
  constructor(code: C, ...args: ArgsFor<Messages['errors'][C]>) {
    super(message(code, ...args))
    this.name = 'AppError'
  }
}

export const textOf = (value: Text) => (typeof value === 'string' ? value : value.text)

/** Turn anything that was thrown into something the interface can show. */
export function toText(error: unknown): Text {
  if (error instanceof MessageError) return error.detail
  return error instanceof Error ? error.message : String(error)
}

export function translateText(value: Text | undefined, t: Translator) {
  if (value === undefined || typeof value === 'string') return value ?? ''
  const { code, params, text } = value
  const reason = params?.detail
  const detail = isMessageCode(reason)
    ? t.maybe('errors.' + reason, { ...params, detail: '' })?.trim()
    : undefined
  return t.maybe('errors.' + code, detail === undefined ? params : { ...params, detail }) ?? text
}
