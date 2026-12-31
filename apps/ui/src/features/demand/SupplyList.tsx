import { clientFacts, clients, loadsOnDemand, type Client } from '@fledgent/contracts'
import { ArrowUpRight, CirclePlus, Sparkles } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { OpenRow } from '../../components/details/OpenRow'
import { Notice } from '../../components/Notice'
import { Filters } from '../../components/shelf/Filters'
import { SearchBox } from '../../components/shelf/SearchBox'
import { ToolButton } from '../../components/shelf/ToolRow'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { tokensOf } from '../../lib/kit'
import { matches } from '../../lib/matches'
import { modeOf, refuses, sharesOnly } from '../../lib/ways'
import type { Supplied, Supplies } from './rows'
import { SupplyMark } from './SupplyMark'
import { useUse } from './useUse'

/** What is shown of the list. It stays while one of the lines is open. */
export type Look = { part: Supplied['kind']; query: string }

/**
 * How each MCP server and skill gets into the sessions of a client, and which of them this project does
 * without. The switches are about this project. The settings of the client stay as they are.
 */
export function SupplyList({
  ctx,
  client,
  supplies: { servers, skills, waste },
  look: { part, query },
  change,
  open,
}: {
  ctx: Ctx
  client: Client
  supplies: Supplies
  look: Look
  change: (look: Look) => void
  open: (x: Supplied) => void
}) {
  const { t, fmt } = useI18n()
  const { a, send, go } = ctx,
    name = { client: names[client] },
    { busy, flip } = useUse(ctx)
  const list: Supplied[] = part === 'server' ? servers : skills,
    found = list.filter((x) => matches(query, x.name, x.about, x.of.name)),
    given = list.some((x) => x.way === 'given')
  const elsewhere = (a.freehand?.routes ?? []).filter(
    (r) => r.used && !r.enabled && clients.some((c) => c === r.origin && c !== client),
  ).length
  const page = part === 'server' ? 'mcp' : 'skills'
  return (
    <>
      <h2>{t('freehand.supplies')}</h2>
      {sharesOnly(a) && (
        <Notice>
          {t('demand.sharedOnly', name)}{' '}
          <button className="link" onClick={() => void send({ op: 'onDemand', enabled: true })}>
            {t('demand.useOwn')}
          </button>
        </Notice>
      )}
      {loadsOnDemand(a) && refuses(a, client) && (
        <Notice kind="warn">{t('demand.refuses', name)}</Notice>
      )}
      <div className="supplyTools">
        <Filters
          label={t('demand.parts')}
          chosen={part}
          choose={(part) => change({ part, query })}
          items={[
            { id: 'server', name: t('map.servers'), count: servers.length },
            { id: 'skill', name: t('map.kitTitle'), count: skills.length },
          ]}
        />
        <SearchBox
          label={t('demand.find')}
          placeholder={t('demand.find')}
          value={query}
          change={(query) => change({ part, query })}
          clear={() => change({ part, query: '' })}
        />
      </div>
      {part === 'skill' && !!waste.length && (
        <div className="supplyWaste">
          <small>{t('demand.saves', { tokens: fmt.number(tokensOf(waste)) })}</small>
          <ToolButton
            main
            icon={Sparkles}
            name={t('demand.doWithout', { count: waste.length })}
            disabled={busy}
            onClick={() => void send({ op: 'skillUse', skills: waste.map((s) => s.name), used: false })}
          />
        </div>
      )}
      {found.length ? (
        <ul className="rowList supplyList">
          {found.map((x) => (
            <OpenRow
              key={x.id}
              mark={<SupplyMark x={x} />}
              name={x.name}
              about={
                <span data-asks={x.way === 'bound' || undefined}>
                  {t(`demand.way_${x.way}`, name)}
                  {x.why && ' · ' + x.why}
                </span>
              }
              chosen={false}
              open={() => open(x)}
            >
              {x.use && (
                <Toggle
                  on={x.use.on}
                  disabled={busy}
                  flip={() => flip(x)}
                  label={t(x.use.on ? 'mcp.turnOffNamed' : 'mcp.turnOnNamed', { name: x.name })}
                />
              )}
            </OpenRow>
          ))}
        </ul>
      ) : (
        <p>
          {t(
            query ? 'demand.noneFound' : part === 'server' ? 'demand.noServers' : 'demand.noSkills',
            name,
          )}
        </p>
      )}
      <div className="detailsActs">
        <button className="btn" onClick={() => go(page)}>
          {t(part === 'server' ? 'demand.toServers' : 'demand.toSkills')}
          <ArrowUpRight />
        </button>
        <button className="btn" onClick={() => go(page, 'discover')}>
          <CirclePlus />
          {t(part === 'server' ? 'mcp.goDiscover' : 'demand.moreSkills')}
        </button>
      </div>
      <small>
        {t('demand.untouched', name)}
        {given && ' ' + t('demand.givenNote')}
        {part === 'skill' &&
          modeOf(a, client) === 'all' &&
          clientFacts[client].readsSkills &&
          ' ' + t('demand.readsSkills', name)}
        {part === 'server' && elsewhere > 0 && ' ' + t('demand.elsewhere', { count: elsewhere })}
      </small>
    </>
  )
}
