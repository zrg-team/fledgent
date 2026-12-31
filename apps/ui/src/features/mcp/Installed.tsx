import { loadsOnDemand, type Route } from '@fledgent/contracts'
import { Cable, CirclePlus, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Chip } from '../../components/Chip'
import { Fact } from '../../components/PageBar'
import { Filters } from '../../components/shelf/Filters'
import { SearchBox } from '../../components/shelf/SearchBox'
import { ShelfHead, type ShelfPart } from '../../components/shelf/ShelfHead'
import { ShelfTable } from '../../components/shelf/ShelfTable'
import { ToolButton, ToolRow } from '../../components/shelf/ToolRow'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { clientOf, originLabel } from '../../lib/clients'
import { matches } from '../../lib/matches'
import { describe, serverTitle } from '../../lib/servers'
import { toolCount } from '../../lib/toolCount'
import type { ListState } from '../../lib/useAsk'
import { inUse } from '../../lib/ways'
import { VaultButton } from '../vault/VaultButton'
import type { Dialog } from './catalog'
import { installedOf } from './items'
import { ServerMark } from './ServerMark'
import type { ServerChoice } from './ServerMenu'
import { ServerPanel } from './ServerPanel'
import { canAsk, isOwn, needsLook, standingOf, toneOf, type Standing } from './standing'

const filters = {
  filterAll: () => true,
  filterOn: (_: Route, __: Standing, on: boolean) => on,
  filterOff: (_: Route, __: Standing, on: boolean) => !on,
  filterOnline: (r: Route) => r.transport === 'http',
  filterLook: (_: Route, s: Standing) => needsLook(s),
}
type Filter = keyof typeof filters

/** The servers of this agent: which are on, whether they answer and what they can do. */
export function Installed({
  ctx,
  show,
  lists,
  ask,
  askAll,
  opened,
  open,
  toggle,
  install,
  addOwn,
  choose,
}: {
  ctx: Ctx
  show: (part: ShelfPart) => void
  lists: Record<string, ListState>
  ask: (key: string) => void
  askAll: (keys: string[]) => void
  /** The server whose details are open. */
  opened?: string
  open: (key?: string) => void
  toggle: (r: Route) => void
  install: (choice: ServerChoice) => void
  addOwn: () => void
  choose: (dialog: Dialog, key: string) => void
}) {
  const { t, fmt } = useI18n()
  const [filter, select] = useState<Filter>('filterAll'),
    [query, search] = useState('')
  const all = installedOf(ctx.a.freehand?.routes ?? [])
    .map((r) => ({
      ...{ r, title: serverTitle(r, t), standing: standingOf(r, lists[r.key], ctx) },
      used: inUse(ctx.a, r),
    }))
    .sort((x, y) => +y.used - +x.used || x.title.localeCompare(y.title))
  const fits = ({ r, title, standing, used }: (typeof all)[number]) =>
    filters[filter](r, standing, used) &&
    matches(query, r.name, title, describe(r, t), originLabel(t, r.origin), r.tool)
  const list = all.filter(fits)
  const on = all.filter((x) => x.used),
    tools = on.reduce((n, x) => n + (toolCount(x.r) ?? 0), 0),
    unknown = on.filter((x) => toolCount(x.r) === undefined && !needsLook(x.standing)).length,
    broken = on.filter((x) => needsLook(x.standing)).length,
    askable = on.filter((x) => canAsk(x.r, x.standing)).map((x) => x.r.key),
    checking = all.some((x) => x.standing === 'checking')
  const detail = all.find((x) => x.r.key === opened)

  // A server that opens from elsewhere must not be hidden by a filter.
  useEffect(() => {
    if (!detail) return
    if (!fits(detail)) {
      select('filterAll')
      search('')
    }
    requestAnimationFrame(() =>
      document
        .querySelector(`.shelfTable [data-key="${CSS.escape(detail.r.key)}"]`)
        ?.scrollIntoView({ block: 'nearest' }),
    )
  }, [opened])

  return (
    <>
      <ShelfHead
        of="mcp"
        count={all.length}
        chosen="installed"
        choose={show}
        facts={
          !!all.length && (
            <>
              {(!unknown || !!tools) && <Fact>{t('mcp.toolCount', { count: tools })}</Fact>}
              {unknown > 0 && <Fact>{t('mcp.factUnknown', { count: unknown })}</Fact>}
              {broken > 0 && <Fact>{t('mcp.factBroken', { count: broken })}</Fact>}
              <span>{t(loadsOnDemand(ctx.a) ? 'mcp.factLoaded' : 'mcp.factDirect')}</span>
            </>
          )
        }
      />
      {!!all.length && (
        <ToolRow
          tools={
            <>
              <ToolButton
                quiet
                icon={RefreshCw}
                name={t(checking ? 'mcp.checking' : 'mcp.checkAll')}
                busy={checking}
                disabled={checking || !askable.length}
                onClick={() => askAll(askable)}
              />
              <VaultButton ctx={ctx} onAdd={addOwn} />
              <ToolButton main icon={CirclePlus} name={t('common.addMcp')} onClick={addOwn} />
            </>
          }
        >
          <Filters
            label={t('mcp.filters')}
            chosen={filter}
            choose={select}
            items={(Object.keys(filters) as Filter[]).map((id) => ({
              id,
              name: t(`mcp.${id}`),
              count: all.filter((x) => filters[id](x.r, x.standing, x.used)).length,
            }))}
          />
          <SearchBox
            label={t('mcp.search')}
            placeholder={t('mcp.find')}
            value={query}
            change={search}
            clear={() => search('')}
          />
        </ToolRow>
      )}
      {list.length ? (
        <ShelfTable
          label={t('mcp.installedTab')}
          name={t('mcp.colServer')}
          items={list}
          id={({ r }) => r.key}
          lead={({ r, title, standing }) => ({
            mark: <ServerMark r={r} standing={standing} />,
            name: title,
            about: describe(r, t),
          })}
          chosen={opened}
          open={open}
          columns={[
            {
              name: t('mcp.colFrom'),
              side: 'left',
              from: 'l',
              value: ({ r }) => originLabel(t, r.origin),
            },
            {
              name: t('mcp.colPlace'),
              side: 'left',
              from: 'l',
              value: ({ r }) => t(r.transport === 'http' ? 'mcp.place_online' : 'mcp.place_here'),
            },
            {
              name: t('mcp.colTools'),
              from: 'm',
              value: ({ r }) => {
                const count = toolCount(r)
                return count === undefined ? '–' : fmt.number(count)
              },
            },
            {
              name: t('mcp.colResult'),
              side: 'left',
              value: ({ r, standing }) => (
                <Chip tone={toneOf(standing)}>
                  {t(`mcp.result_${standing}`, { client: clientOf(r) })}
                </Chip>
              ),
            },
            {
              name: t('mcp.filterOn'),
              quiet: true,
              value: ({ r, title, used }) =>
                (!r.issue || used) && (
                  <Toggle
                    on={used}
                    flip={(e) =>
                      used || r.projectFile || isOwn(ctx.a, r)
                        ? toggle(r)
                        : install({ button: e.currentTarget, server: r })
                    }
                    label={t(used ? 'mcp.turnOffNamed' : 'mcp.turnOnNamed', { name: title })}
                  />
                ),
            },
          ]}
        />
      ) : (
        <div className="card blank">
          <Cable />
          <h2>{t(!all.length ? 'mcp.noneInstalled' : query ? 'mcp.noneFound' : 'mcp.noneInFilter')}</h2>
          {!all.length && (
            <>
              <p>{t('mcp.noneInstalledBody')}</p>
              <div className="flex">
                <button className="btn" onClick={addOwn}>
                  <CirclePlus />
                  {t('common.addMcp')}
                </button>
                <button className="btn primary" onClick={() => show('discover')}>
                  {t('mcp.goDiscover')}
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {!!all.length && <p className="shelfNote">{t('mcp.checkBody')}</p>}
      {detail && (
        <ServerPanel
          key={detail.r.key}
          ctx={ctx}
          r={detail.r}
          standing={detail.standing}
          state={lists[detail.r.key]}
          close={() => open(undefined)}
          ask={() => ask(detail.r.key)}
          choose={(dialog) => choose(dialog, detail.r.key)}
        />
      )}
    </>
  )
}
