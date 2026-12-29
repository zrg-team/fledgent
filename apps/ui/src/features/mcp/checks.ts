import type { Preset, Route } from '@fledgent/contracts'
import { translateText, type Translator } from '@fledgent/i18n'
import type { CheckItem, CheckState } from '../../components/shelf/CheckList'
import { presetOfRoute } from '../../lib/servers'
import type { ListState } from '../../lib/useAsk'
import { versionOf } from './items'
import type { Standing } from './standing'

type CheckId = 'link' | 'place' | 'rights' | 'key' | 'data' | 'version'
const make = (t: Translator, id: CheckId, state: CheckState, text: string): CheckItem => ({
  id,
  state,
  meaning: t(`mcp.state_${state}`),
  title: t(`mcp.check_${id}`),
  text,
})

/** What a server from another project does with this computer and with what the agent asks. */
function listedChecks(t: Translator, p: Preset): CheckItem[] {
  if ('url' in p)
    return [
      make(t, 'place', 'warn', t('mcp.place_host', { host: new URL(p.url).host })),
      make(t, 'key', 'pass', t('mcp.key_none')),
    ]
  return [
    make(t, 'rights', 'warn', t(p.writes ? 'mcp.rights_write' : 'mcp.rights_user')),
    make(t, 'place', 'pass', t('mcp.place_listed', { runner: p.command })),
    make(t, 'key', 'pass', t('mcp.key_none')),
    ...(p.keeps ? [make(t, 'data', 'pass', t('mcp.data_keeps', { place: p.keeps }))] : []),
  ]
}

/** Before a server from the list is added. The version is known, because Fledgent sets it. */
export function presetChecks(t: Translator, p: Preset) {
  const version = versionOf(p)
  return [
    ...listedChecks(t, p),
    ...(version ? [make(t, 'version', 'pass', t('mcp.version_fixed', { version }))] : []),
  ]
}

function linkCheck(t: Translator, r: Route, standing: Standing, state?: ListState) {
  if (r.issue) return [make(t, 'link', 'fail', translateText(r.issue, t))]
  if (standing === 'failed') return [make(t, 'link', 'fail', translateText(state?.problem ?? '', t))]
  if (standing === 'checking')
    // Only a server from the list is downloaded by its first start.
    return presetOfRoute(r) && r.transport === 'stdio'
      ? [make(t, 'link', 'warn', t('mcp.startsSlow'))]
      : []
  if (standing === 'locked') return [make(t, 'link', 'warn', t('mcp.link_locked'))]
  if (standing === 'unchecked') return [make(t, 'link', 'warn', t('mcp.link_unchecked'))]
  if (standing === 'works' && r.tools)
    return [make(t, 'link', 'pass', t('mcp.link_works', { count: r.tools.length }))]
  return []
}

/** Everything known about a server that is on this computer or built in. */
export function routeChecks(t: Translator, r: Route, standing: Standing, state?: ListState) {
  const listed = presetOfRoute(r),
    link = linkCheck(t, r, standing, state)
  if (r.origin === 'builtin')
    return [
      ...link,
      make(t, 'rights', 'pass', t('mcp.rights_read')),
      make(t, 'place', 'pass', t('mcp.place_builtin')),
    ]
  const key = r.locked ? [make(t, 'key', 'pass', t('mcp.key_vault'))] : []
  if (listed)
    return [...link, ...listedChecks(t, listed).filter((c) => !r.locked || c.id !== 'key'), ...key]
  return [
    ...link,
    ...(r.transport === 'http'
      ? [make(t, 'place', 'warn', t('mcp.place_other'))]
      : [
          make(t, 'rights', 'warn', t('mcp.rights_user')),
          make(t, 'place', 'pass', t('mcp.place_local')),
        ]),
    ...key,
  ]
}
