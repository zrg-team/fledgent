import { clientFacts, clients, each, type Client, type Route } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'

/** Product names are the same in every language. */
export const names = each((c) => clientFacts[c].name)
/** Placement in the launch profile, shared by Team and project instructions. */
export function guidePlacement(c: Client, t: Translator) {
  const { delivery } = clientFacts[c].guide
  return delivery === 'file'
    ? t('team.deliveryFile')
    : delivery === 'append'
      ? t('team.deliveryAppend')
      : delivery === 'developer'
        ? t('team.deliveryDeveloper')
        : t('guides.own')
}
export const namesOf = (list: readonly Client[]) => list.map((c) => names[c])
/** For a sentence that has to name them all, with `fmt.list`. */
export const allNames = namesOf(clients)

/** A text that only one client has, in the file with its name in packages/i18n. */
export const ownText = (
  t: Translator,
  c: Client,
  text: 'remembers' | 'memory' | 'tests' | 'packed' | `get_${string}`,
) => t.maybe(`${c}.${text}`)

export function originLabel(t: Translator, origin: Route['origin']) {
  if (origin === 'local' || origin === 'builtin') return t(`common.source_${origin}`)
  return origin === 'freehand' ? 'Freehand' : names[origin]
}
/** The client that has this server in its own settings. Empty when no client has. */
export const clientOf = ({ origin }: Pick<Route, 'origin'>) =>
  (clients as readonly string[]).includes(origin) ? names[origin as Client] : ''
