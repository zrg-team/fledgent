import type { Route, ToolGroup } from '@fledgent/contracts'
import { Cable, CirclePlus } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Fact } from '../../components/PageBar'
import { Filters } from '../../components/shelf/Filters'
import { SearchBox } from '../../components/shelf/SearchBox'
import { ShelfHead, type ShelfPart } from '../../components/shelf/ShelfHead'
import { Shop } from '../../components/shelf/Shop'
import { ToolButton, ToolRow } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { matches } from '../../lib/matches'
import { groupIcons, groups } from '../../lib/servers'
import { installedOf, isOnline, itemAbout, itemTitle, libraryItems, type Item } from './items'
import { ServerCard } from './ServerCard'
import { ServerDetails } from './ServerDetails'
import { quickServer, type ServerChoice } from './ServerMenu'

const views = {
  all: () => true,
  builtin: (x: Item) => !x.preset,
  other: (x: Item) => !!x.preset,
  here: (x: Item) => !isOnline(x),
  online: isOnline,
}
type View = keyof typeof views
const page = 24

/** Every server that can be turned on: the built-in ones and checked ones from other projects. */
export function Discover({
  ctx,
  rows,
  show,
  toggle,
  addOwn,
  reveal,
  added,
  install,
}: {
  ctx: Ctx
  rows: Route[]
  show: (part: ShelfPart) => void
  toggle: (r: Route) => void
  addOwn: () => void
  reveal: (key: string) => void
  added: (id: string) => void
  install: (choice: ServerChoice) => void
}) {
  const { t, fmt } = useI18n()
  const [view, select] = useState<View>('all'),
    [group, choose] = useState<ToolGroup>(),
    [query, search] = useState(''),
    [size, grow] = useState(page),
    [opened, open] = useState<string>()
  const items = libraryItems(rows)
  const found = items.filter(
    (x) =>
      views[view](x) &&
      matches(
        query,
        itemTitle(x, t),
        itemAbout(x, t),
        t(`toolGroup.${x.group}`),
        x.preset?.by,
        x.route?.name,
        x.route?.tool,
      ),
  )
  const count = (g: ToolGroup) => found.filter((x) => x.group === g).length,
    top = Math.max(...groups.map(count), 1),
    shown = found.filter((x) => !group || x.group === group),
    detail = items.find((x) => x.id === opened)
  /** Every new list starts at its first page. */
  const fresh =
    <T,>(change: (value: T) => void) =>
    (value: T) => {
      change(value)
      grow(page)
    }
  return (
    <>
      <ShelfHead
        of="mcp"
        count={installedOf(rows).length}
        chosen="discover"
        choose={show}
        facts={
          <>
            <Fact>{t('mcp.factAll', { count: items.length })}</Fact>
            <Fact>{t('mcp.factBuiltin', { count: items.filter(views.builtin).length })}</Fact>
            <span>{t('mcp.factFree')}</span>
          </>
        }
      />
      <ToolRow
        found={t('mcp.serverCount', { count: shown.length })}
        tools={<ToolButton icon={CirclePlus} name={t('common.addMcp')} onClick={addOwn} />}
      >
        <Filters
          label={t('mcp.views')}
          chosen={view}
          choose={fresh(select)}
          items={(Object.keys(views) as View[]).map((id) => ({ id, name: t(`mcp.view_${id}`) }))}
        />
        <SearchBox
          label={t('mcp.search')}
          placeholder={t('mcp.find')}
          value={query}
          change={fresh(search)}
          clear={() => fresh(search)('')}
        />
      </ToolRow>
      <Shop
        title={t('mcp.topicsTitle')}
        note={t('mcp.topicsNote')}
        all={t('mcp.allTopics')}
        topics={groups.map((g) => ({
          id: g,
          icon: groupIcons[g],
          name: t(`toolGroup.${g}`),
          value: fmt.number(count(g)),
          share: count(g) / top,
          label: t('mcp.topicLine', { group: t(`toolGroup.${g}`), count: count(g) }),
        }))}
        chosen={group}
        choose={fresh(choose)}
        about={view === 'all' ? undefined : t(`mcp.viewNote_${view}`)}
        more={shown.length > size ? () => grow(size + page) : undefined}
      >
        {shown.slice(0, size).map((x) => {
          const server = quickServer(ctx, x)
          return (
            <ServerCard
              key={x.id}
              item={x}
              on={opened === x.id}
              open={() => open(x.id)}
              toggle={toggle}
              install={server ? (button) => install({ button, server }) : undefined}
            />
          )
        })}
        {!shown.length && (
          <div className="card blank">
            <Cable />
            <h2>{t('mcp.noneFound')}</h2>
            <p>{t('mcp.noneFoundBody')}</p>
          </div>
        )}
      </Shop>
      {detail && (
        <ServerDetails
          key={detail.id}
          ctx={ctx}
          item={detail}
          close={() => open(undefined)}
          toggle={toggle}
          reveal={reveal}
          added={added}
        />
      )}
    </>
  )
}
