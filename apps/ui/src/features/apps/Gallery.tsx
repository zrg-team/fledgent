import { appGroups, apps, type App, type AppGroup, type View } from '@fledgent/contracts'
import { Pause, Play, SearchX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Heading } from '../../components/Heading'
import { Filters } from '../../components/shelf/Filters'
import { SearchBox } from '../../components/shelf/SearchBox'
import { ToolButton, ToolRow } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { useMachine } from '../../lib/useMachine'
import { AppCard } from './AppCard'
import { findApps } from './find'
import { ownFirst, usersOf } from './model'
import { createPreviews, useMotion } from './usePreview'

export type Search = { query: string; group: AppGroup | 'all' }

/** All apps as pictures. The ones in use come first. */
export function Gallery({
  agents,
  search: { query, group },
  change,
  last,
  open,
}: {
  agents: View[]
  search: Search
  change: (search: Search) => void
  /** The app that the user comes back from. */
  last?: string
  open: (id: string) => void
}) {
  const { t } = useI18n()
  const { machine } = useMachine(),
    motion = useMotion()
  const [previews] = useState(createPreviews)
  const grid = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (last) grid.current?.querySelector<HTMLElement>(`[data-app="${last}"]`)?.focus()
  }, [])
  const found = findApps(query, t)
  // Without a search, the ones in use come first. Otherwise the best answer does.
  const shown = (query.trim() ? found.apps : ownFirst(found.apps, agents)).filter(
    (x) => group === 'all' || x.group === group,
  )
  // Everything at once needs an order that can be read: what is in use, then one kind after the other.
  const own = (x: App) => usersOf(agents, x.id).length > 0,
    whole = group === 'all' && !query.trim()
  const parts = whole
    ? [
        { id: 'mine' as const, apps: shown.filter(own) },
        ...appGroups.map((id) => ({ id, apps: shown.filter((x) => x.group === id && !own(x)) })),
      ].filter((x) => x.apps.length)
    : [{ id: undefined, apps: shown }]
  const groups = appGroups.filter((g) => apps.some((x) => x.group === g))
  return (
    <div className="page">
      <Heading title={t('app.page_apps')} sub={t('apps.subtitle')} />
      <ToolRow
        tools={
          <ToolButton
            quiet
            on={motion.on}
            icon={motion.on ? Pause : Play}
            name={t('apps.motion')}
            onClick={motion.flip}
          />
        }
      >
        <Filters
          label={t('apps.groups')}
          items={(['all', ...groups] as const).map((id) => ({ id, name: t(`apps.group_${id}`) }))}
          chosen={group}
          choose={(id) => change({ query, group: id })}
        />
        <SearchBox
          first
          label={t('apps.search')}
          placeholder={t('apps.searchHint')}
          value={query}
          change={(text) => change({ query: text, group })}
          clear={() => change({ query: '', group })}
        />
      </ToolRow>
      {found.close && shown.length > 0 && <p className="shelfNote">{t('apps.close')}</p>}
      {shown.length ? (
        <div ref={grid} className="appParts">
          {parts.map((part) => (
            <section key={part.id ?? 'found'}>
              {part.id && (
                <h2 className="part">
                  {t(`apps.group_${part.id}`)}
                  <small>{part.apps.length}</small>
                </h2>
              )}
              <div className="appGrid" data-part={part.id}>
                {part.apps.map((app) => (
                  <AppCard
                    key={app.id}
                    app={app}
                    agents={agents}
                    machine={machine}
                    motion={motion.on}
                    previews={previews}
                    open={() => open(app.id)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="card blank">
          <SearchX />
          <h2>{t('apps.noMatch', { query })}</h2>
          <button className="btn" onClick={() => change({ query: '', group: 'all' })}>
            {t('apps.showAll')}
          </button>
        </div>
      )}
    </div>
  )
}
