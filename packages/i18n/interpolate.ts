import type { Params } from './types'

/** Fill {placeholders}. Only {count} is formatted, so versions and IDs stay as written. */
export function interpolate(
  text: string,
  params: Params | undefined,
  count: (n: number) => string = String,
) {
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = params && Object.hasOwn(params, name) ? params[name] : undefined
    if (value === undefined) return placeholder
    return name === 'count' && typeof value === 'number' ? count(value) : String(value)
  })
}
