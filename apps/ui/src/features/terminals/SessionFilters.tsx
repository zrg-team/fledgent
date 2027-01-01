import { clients, type AgentIcon } from '@fledgent/contracts'
import { Activity, CircleCheck, MessageCircleQuestionMark, SquareTerminal } from 'lucide-react'
import { useMemo } from 'react'
import type { Ctx } from '../../app/context'
import { StillBot } from '../../components/Brand'
import type { FilterGroup } from '../../components/FilterMenu'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { worked } from '../../lib/here'
import { useClients } from '../../lib/useClients'
import { MemberIcon } from '../team/MemberIcon'
import { useTeam } from '../team/store'
import { nobody, spans, states, widened, type Filter, type Span, type State } from './filter'

const signs = {
  waiting: MessageCircleQuestionMark,
  working: Activity,
  ready: SquareTerminal,
  finished: CircleCheck,
}
const says = {
  waiting: 'terminals.mood_waiting',
  working: 'terminals.mood_working',
  ready: 'terminals.mood_idle',
  finished: 'terminals.done',
} as const

/** All that the list of sessions can be narrowed to, for the menu and for what stands below it. */
export function useSessionFilters({
  agents,
  icons,
  only,
  filter,
  change,
}: {
  agents: Ctx['db']['agents']
  icons: Record<string, AgentIcon>
  /** The page of one project has nothing to choose there. */
  only?: string
  filter: Filter
  change: (next: Filter) => void
}): FilterGroup[] {
  const { t } = useI18n()
  const project = only ?? filter.project
  const { members } = useTeam(project)
  // The sessions of a client stay when its program is gone.
  const here = useClients([filter.client, ...worked(agents)])
  return useMemo(() => {
    const set = <K extends keyof Filter>(part: K, id: string) =>
      change({ ...widened(filter, [part]), ...(id && { [part]: id as Filter[K] }) })
    const icon = project ? icons[project] : undefined
    const groups: FilterGroup[] = [
      {
        ...{ id: 'project', name: t('terminals.byProject'), chosen: filter.project ?? '' },
        choose: (id) => set('project', id),
        items: only
          ? []
          : agents.map((a) => ({
              ...{ id: a.id, name: a.name },
              mark: icons[a.id] && <StillBot icon={icons[a.id]!} />,
            })),
      },
      {
        ...{ id: 'member', name: t('terminals.who'), chosen: filter.member ?? '' },
        choose: (id) => set('member', id),
        items: members.length
          ? [
              { id: nobody, name: t('terminals.mainAgent'), mark: icon && <StillBot icon={icon} /> },
              ...members.map((m) => ({
                ...{ id: m.id, name: m.name },
                mark: <MemberIcon member={m} project={{ id: project, icon }} size={20} />,
              })),
            ]
          : [],
      },
      {
        ...{ id: 'client', name: t('terminals.byClient'), chosen: filter.client ?? '' },
        choose: (id) => set('client', id),
        items: here.map((id) => ({
          ...{ id, name: names[id] },
          mark: <Logo index={clients.indexOf(id)} />,
        })),
      },
      {
        ...{ id: 'state', name: t('terminals.byState'), chosen: filter.state ?? '' },
        choose: (id) => set('state', id),
        items: states.map((id: State) => {
          const Sign = signs[id]
          return { id, name: t(says[id]), mark: <Sign /> }
        }),
      },
      {
        ...{ id: 'span', name: t('terminals.byTime'), chosen: filter.span ?? '' },
        choose: (id) => set('span', id),
        items: spans.map((id: Span) => ({ id, name: t(`terminals.span_${id}`) })),
      },
    ]
    // Where there is only one, there is nothing to choose.
    return groups.filter((g) => g.items.length > 1 || g.chosen)
  }, [agents, icons, only, project, members, here, filter, change, t])
}
