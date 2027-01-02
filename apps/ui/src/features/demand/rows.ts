import {
  clientFacts,
  type Client,
  type InstalledSkill,
  type Kit,
  type Route,
  type View,
} from '@fledgent/contracts'
import { translateText, type Translator } from '@fledgent/i18n'
import { names } from '../../lib/clients'
import { kitOf, suggested } from '../../lib/kit'
import { describe, serverTitle } from '../../lib/servers'
import { modeOf, serverWay, skillWays, usesSkill, type Way } from '../../lib/ways'

/** One server or skill as the sessions of a client get it. */
export type Supplied = {
  id: string
  name: string
  about: string
  way: Way
  /** Why it is not loaded on demand, or what is different about it. */
  why?: string
  /** Its switch, for this project only. Without it somebody else decides. */
  use?: { on: boolean; change: Change }
} & ({ kind: 'server'; of: Route } | { kind: 'skill'; of: InstalledSkill })
type ServerRow = Extract<Supplied, { kind: 'server' }>
type SkillRow = Extract<Supplied, { kind: 'skill' }>
export type Change =
  | { op: 'route'; key: string; enabled: boolean }
  | { op: 'serverUse'; key: string; used: boolean }
  | { op: 'skillUse'; skills: string[]; used: boolean }

const order: Way[] = ['bound', 'demand', 'given', 'client', 'off']
const sorted = <Row extends Supplied>(rows: Row[]) =>
  rows.sort((x, y) => order.indexOf(x.way) - order.indexOf(y.way) || x.name.localeCompare(y.name))

function serverRows(a: View, c: Client, t: Translator): ServerRow[] {
  const chosen = modeOf(a, c) === 'chosen',
    client = { client: names[c] }
  const rows = (a.freehand?.routes ?? []).flatMap((r): ServerRow[] => {
    const own = r.origin === c,
      switched = own && (!chosen || r.used !== undefined),
      way = serverWay(a, r, c) ?? ((own && chosen) || r.localId ? 'off' : undefined)
    if (!way || (r.issue && way === 'off') || (r.twins?.includes(c) && r.enabled && !own)) return []
    const why =
      way === 'bound' && r.bound
        ? translateText(r.bound, t)
        : way === 'client' && r.native
          ? translateText(r.native, t)
          : undefined
    // A server from the settings of the client stays there. Only this project does without it.
    const use = switched
      ? r.used === undefined
        ? undefined
        : { on: way !== 'off', change: { op: 'serverUse', key: r.key, used: way === 'off' } as const }
      : r.projectFile && way === 'off'
        ? undefined
        : { on: way !== 'off', change: { op: 'route', key: r.key, enabled: way === 'off' } as const }
    return [
      {
        ...{ id: r.key, kind: 'server', of: r, name: serverTitle(r, t), about: describe(r, t) },
        ...{
          way,
          use,
          why: why ?? (use || way !== 'client' ? undefined : t('demand.asksItself', client)),
        },
      },
    ]
  })
  return sorted(rows)
}

function skillRows(a: View, kit: Kit, c: Client, t: Translator): SkillRow[] {
  const ways = skillWays(a, kit, c),
    all = modeOf(a, c) === 'all'
  const rows = kit.skills.flatMap((s): SkillRow[] => {
    const way = ways.get(s.id)
    if (!way) return []
    const learned = s.scope === 'learned'
    return [
      {
        ...{ id: s.id, kind: 'skill', of: s, name: s.name, about: s.description, way },
        why:
          way === 'client' && all && !clientFacts[c].readsSkills
            ? t(s.plain ? 'demand.ownRules' : 'demand.ownSettings', { client: names[c] })
            : undefined,
        use: learned
          ? undefined
          : { on: usesSkill(a, s), change: { op: 'skillUse', skills: [s.name], used: way === 'off' } },
      },
    ]
  })
  return sorted(rows)
}

/** All MCP servers and skills of a project, as the sessions of one client get them. */
export type Supplies = {
  servers: ServerRow[]
  skills: SkillRow[]
  /** Skills that this project does not use. They only cost something while the client lists them itself. */
  waste: InstalledSkill[]
}
export function suppliesOf(a: View, c: Client, t: Translator): Supplies {
  const kit = kitOf(a)
  return {
    servers: serverRows(a, c, t),
    skills: skillRows(a, kit, c, t),
    waste:
      modeOf(a, c) === 'off'
        ? suggested(kit).filter((s) => s.scope !== 'learned' && s.clients.includes(c) && usesSkill(a, s))
        : [],
  }
}
