import { presets, type Preset, type Route, type ToolGroup } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { describe, groups, meta, serverTitle } from '../../lib/servers'

/** One entry of the library: a server this agent can use, or a listed one that is not added yet. */
export type Item = { id: string; group: ToolGroup; route?: Route; preset?: Preset }

/** What this agent has. A built-in server counts once it is on. */
export const installedOf = (routes: Route[]) => routes.filter((r) => r.enabled || r.origin !== 'builtin')

export function libraryItems(routes: Route[]): Item[] {
  const listed = presets.map((preset): Item => {
    const same = routes.filter((r) => r.preset === preset.id && !r.issue)
    const route = same.find((r) => r.enabled) ?? same.find((r) => r.localId) ?? same[0]
    return { id: preset.id, group: preset.group, preset, route }
  })
  const own = routes.flatMap((route): Item[] => {
    const known = meta(route)
    return known ? [{ id: route.key, group: known.group, route }] : []
  })
  return [...listed, ...own].sort((a, b) => groups.indexOf(a.group) - groups.indexOf(b.group))
}

export const itemTitle = ({ preset, route }: Item, t: Translator) =>
  preset?.title ?? (route ? serverTitle(route, t) : '')

export const itemAbout = ({ preset, route }: Item, t: Translator) =>
  preset ? t(`presetAbout.${preset.id}`) : route ? describe(route, t) : ''

export const isOnline = ({ preset, route }: Item) =>
  preset ? 'url' in preset : route?.transport === 'http'

/** The version that Fledgent asks for, such as 1.6.7 in package@1.6.7 and package==1.6.7. */
export const versionOf = (p: Preset) =>
  'args' in p ? p.args.map((x) => x.match(/(?:@|==)(\d[\w.]*)$/)?.[1]).find(Boolean) : undefined
