import type { Hit, ViewRow } from '@fledgent/contracts'

/** The reader and the message search use the same IDs, including when a row is updated. */
export const messageKey = (row: Hit) => row.kind + row.id

/** Keep only the opening words. A client can mark its progress reports as incomplete. */
export function messagesOf(rows: ViewRow[]): Hit[] {
  const messages = new Map<string, Hit>()
  for (const row of rows) {
    if (row.kind !== 'ask' && row.kind !== 'say' && row.kind !== 'message') continue
    if (row.kind === 'say' && row.complete === false) continue
    const { id, kind, place, at } = row
    const text = row.text
      .slice(0, 240)
      .replace(/\*\*|`/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (text) {
      const hit = { id, kind, place, at, text: text + (row.text.length > 240 ? '…' : ''), marks: [] }
      messages.set(messageKey(hit), hit)
    }
  }
  return [...messages.values()]
}

/** A page around a jump may overlap the history or precede it. Prefer the reader's newer text. */
export function mergeMessages(history: Hit[], page: Hit[]) {
  if (!history.length) return page
  const all = new Map(history.map((hit) => [messageKey(hit), hit]))
  for (const hit of page) all.set(messageKey(hit), hit)
  return [...all.values()].sort((a, b) => a.place - b.place)
}

/** Several text blocks can share a log position. A selected message has its own identity. */
export function markerAt(messages: Hit[], position?: Hit | number) {
  if (position === undefined) return messages.length - 1
  if (typeof position !== 'number') {
    const at = messages.findIndex((m) => m.kind === position.kind && m.id === position.id)
    if (at >= 0) return at
  }
  const place = typeof position === 'number' ? position : position.place
  const before = messages.findLastIndex((m) => m.place <= place)
  return Math.max(0, before)
}
