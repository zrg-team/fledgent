/** Making one of these takes longer than using it a hundred times, and a list needs one for each row. */
const made = new Map<string, Intl.DateTimeFormat>()
const kinds = {
  time: { hour: 'numeric', minute: '2-digit' },
  date: { month: 'short', day: 'numeric' },
  weekday: { weekday: 'long' },
  month: { month: 'long' },
  monthOfYear: { month: 'long', year: 'numeric' },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>

/** A part of a date, as people write it in this language. */
export function dateText(locale: string, kind: keyof typeof kinds, at: number | Date) {
  const key = locale + ' ' + kind
  let format = made.get(key)
  if (!format) made.set(key, (format = new Intl.DateTimeFormat(locale, kinds[kind])))
  return format.format(at)
}
