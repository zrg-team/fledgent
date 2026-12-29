import { clients, type Memory } from '@fledgent/contracts'
import { CalendarDays, Globe, TriangleAlert, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Logo } from '../../components/Logo'
import { SearchBox } from '../../components/shelf/SearchBox'
import { ToolRow } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { FilterMenu, type FilterGroup } from './FilterMenu'
import { allKinds, kindIcons } from './kinds'
import { PlaceMark } from './MemoryGraph'
import { type Choice, everywhere, fits } from './model'

/**
 * One line above the list: a search, all that can narrow it behind one button, and what can be done
 * with it. What is chosen stands below, so that nobody wonders where the others are.
 */
export function MemoryFilters({
  list,
  choice,
  change,
  places,
  text,
  write,
  children,
}: {
  /** All that there is on this page, or all that the search has found. */
  list: readonly Memory[]
  choice: Choice
  change: (next: Partial<Choice>) => void
  /** The names of all places. Missing where all memories are from the same one. */
  places?: ReadonlyMap<string, string>
  /** What is looked for. */
  text: string
  write: (text: string) => void
  /** What can be done with the memories. */
  children?: ReactNode
}) {
  const { t, fmt } = useI18n()
  /** What the other choices leave. */
  const left = (free: Partial<Choice>) => list.filter((m) => fits(m, { ...choice, ...free }))
  /** One choice for each value that some memory has, with how many it would show. */
  const group = <Id extends string>(
    id: 'kind' | 'place' | 'client',
    name: string,
    values: readonly Id[],
    of: (m: Memory) => readonly string[],
    item: (id: Id) => { name: string; mark: ReactNode },
  ): FilterGroup => {
    const rest = left({ [id]: '' }),
      chosen = choice[id]
    return {
      ...{ id, name, chosen, choose: (next) => change({ [id]: next }) },
      items: values
        .filter((value) => value === chosen || list.some((m) => of(m).includes(value)))
        .map((value) => ({
          ...{ id: value, ...item(value) },
          count: fmt.number(rest.filter((m) => of(m).includes(value)).length),
        })),
    }
  }
  const sorts = (['new', 'check'] as const)
    .map((id) => ({ id, count: left({ sort: id }).length }))
    .filter(({ id, count }) => count > 0 || id === choice.sort)
  const groups = [
    {
      ...{ id: 'sort', name: t('memory.show'), chosen: choice.sort === 'all' ? '' : choice.sort },
      choose: (id: string) => change({ sort: (id || 'all') as Choice['sort'] }),
      items: sorts.map(({ id, count }) => ({
        ...{ id, name: t(`memory.${id}`), count: fmt.number(count) },
        mark: id === 'new' ? <CalendarDays /> : <TriangleAlert />,
      })),
    },
    group(
      'kind',
      t('memory.by_kind'),
      allKinds,
      (m) => [m.kind],
      (id) => {
        const Icon = kindIcons[id]
        return { name: t(`memory.kind_${id}`), mark: <Icon /> }
      },
    ),
    ...(places
      ? [
          group(
            'place',
            t('memory.by_place'),
            [...places.keys()],
            (m) => [m.place],
            (id) => ({
              name: places.get(id)!,
              mark: id === everywhere ? <Globe /> : <PlaceMark id={id} />,
            }),
          ),
        ]
      : []),
    group(
      'client',
      t('memory.by_client'),
      clients,
      (m) => m.clients,
      (id) => ({ name: names[id], mark: <Logo index={clients.indexOf(id)} /> }),
    ),
    // Where all are the same, there is nothing to choose.
  ].filter((g) => g.items.length > (g.id === 'sort' ? 0 : 1) || g.chosen)
  // A place has a line of its own there, with what can be done with it.
  const chosen = groups.filter((g) => g.chosen && g.id !== 'place')
  return (
    <div className="memFind">
      <ToolRow
        tools={
          <>
            <FilterMenu groups={groups} />
            {children}
          </>
        }
      >
        <SearchBox
          label={t('memory.search')}
          placeholder={t('memory.search')}
          value={text}
          change={write}
          clear={() => write('')}
        />
      </ToolRow>
      {chosen.length > 0 && (
        <div className="memPicks">
          {chosen.map((g) => {
            const now = g.items.find((x) => x.id === g.chosen)!
            return (
              <button key={g.id} data-tip={t('memory.showAll')} onClick={() => g.choose('')}>
                {now.mark}
                <span className="cut">{now.name}</span>
                <X />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
