import type { Client, Route } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'

/** Product names are the same in every language. */
export const names: Record<Client, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  opencode: 'OpenCode',
}
/** For a sentence that has to name them all, with `fmt.list`. */
export const allNames = Object.values(names)
export const palette = ['var(--accent)', 'var(--series2)', 'var(--series3)']

export function originLabel(t: Translator, origin: Route['origin']) {
  if (origin === 'local' || origin === 'builtin') return t(`common.source_${origin}`)
  return origin === 'freehand' ? 'Freehand' : names[origin]
}
