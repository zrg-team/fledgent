import { clients, type Memory, type View } from '@fledgent/contracts'
import { CalendarDays, Globe, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Filtered, FilterMenu, type FilterGroup } from '../../components/FilterMenu'
import { Logo } from '../../components/Logo'
import { SearchBox } from '../../components/shelf/SearchBox'
import { ToolRow } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { allKinds, kindIcons } from './kinds'
import { OwnerMark } from './MemberMemory'
import { PlaceMark } from './MemoryGraph'
import { type Choice, everyone, everywhere, fits } from './model'
import { notesOf, type Owners } from './useOwners'

/**
 * One line above the list: a search, all that can narrow it behind one button, and what can be done
 * with it. What is chosen stands below, so that nobody wonders where the others are.
 */
export function MemoryFilters({
  list,
  choice,
  change,
  places,
  owners,
  project,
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
  /** Whose memories they are, in this project. */
  owners: Owners
  project?: View
  /** What is looked for. */
  text: string
  write: (text: string) => void
  /** What can be done with the memories. */
  children?: ReactNode
}) {
  const { t, fmt } = useI18n()
  /** What the other choices leave. */
  const left = (free: Partial<Choice>) =>
    list.filter((m) => fits(m, { ...choice, member: notesOf(choice.member, owners), ...free }))
  /** One choice for each value that some memory has, with how many it would show. */
  const group = <Id extends string>(
    id: 'kind' | 'place' | 'client' | 'member',
    name: string,
    values: readonly Id[],
    of: (m: Memory) => readonly string[],
    item: (id: Id) => { name: string; mark: ReactNode },
    /** Also those that no memory has. */
    all = false,
  ): FilterGroup => {
    const rest = left({ [id]: '' }),
      chosen = choice[id]
    return {
      ...{ id, name, chosen, choose: (next) => change({ [id]: next }) },
      items: values
        .filter((value) => all || value === chosen || list.some((m) => of(m).includes(value)))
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
      'member',
      t('memory.by_member'),
      [...owners.names.keys()],
      (m) => (m.member ? [m.member] : [everyone, ...owners.together]),
      (id) => ({
        name: owners.names.get(id)!,
        mark: <OwnerMark id={id} project={project} size={20} />,
      }),
      true,
    ),
    group(
      'client',
      t('memory.by_client'),
      clients,
      (m) => m.clients,
      (id) => ({ name: names[id], mark: <Logo index={clients.indexOf(id)} /> }),
    ),
    // Where all are the same, there is nothing to choose.
  ].filter((g) => g.items.length > (g.id === 'sort' ? 0 : 1) || g.chosen)
  // A place and a member have a line of their own there, with what can be done with it.
  const chosen = groups.filter(
    (g) => g.id !== 'place' && (g.id !== 'member' || choice.member === everyone),
  )
  return (
    <div className="memFind">
      <ToolRow
        tools={
          <>
            <FilterMenu label={t('memory.filter')} groups={groups} />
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
      <Filtered groups={chosen} />
    </div>
  )
}
