import { modeOf, type ProjectModeId, type WorkKind } from '@fledgent/contracts'
import { Clapperboard, CodeXml, Folder, Image, PenLine, type LucideIcon } from 'lucide-react'
import type { ComponentType, FunctionComponent } from 'react'
import { part } from '../lib/part'
import type { WorkView } from '../features/work/model'
import type { AgentPage, Ctx } from './context'
import { group, tabGroups, type AgentTab, type TabGroup } from './tabs'

/**
 * A type of project. It decides where work opens and which pages come first. Everything around that, such
 * as sessions, files, tasks and settings, is the same in all of them.
 */
export type ProjectMode = {
  id: ProjectModeId
  /** Its name and what it is for, in the language of the user. */
  name: `modes.name_${ProjectModeId}`
  about: `modes.about_${ProjectModeId}`
  icon: LucideIcon
  /** The page that a project opens on. */
  home: AgentTab
  /** Every page once. The first group keeps its names on the screen. */
  groups: readonly TabGroup[]
  /** Pages that only this type has. They are read when one of them opens. */
  pages?: Partial<Record<AgentPage, ComponentType<ModePage>>>
  /** Where somebody works on one thing after another, with a chat beside it. */
  work?: WorkArea
}
export type ModePage = { ctx: Ctx; page: AgentPage; mode: ProjectMode }
export type WorkArea = {
  kind: WorkKind
  /** The page that shows one work, and the one that shows all of them. */
  one: AgentTab
  all: AgentTab
  /** One version, in which a place can be selected. Everything around it is shared. */
  View: FunctionComponent<WorkView>
}

const all = (id: ProjectModeId) =>
  ({
    id,
    name: `modes.name_${id}`,
    about: `modes.about_${id}`,
    home: 'home',
    groups: tabGroups,
  }) as const

const Work = part(
  () => import('../features/work/Work').then((m) => m.Work),
  ['artboard', 'gallery', 'screening', 'shots', 'draft', 'changes'],
)
/** The pages that all projects have, without some of them. */
const rest = (...moved: AgentTab[]) =>
  tabGroups
    .slice(1)
    .map(({ name, tabs }) => ({ name, tabs: tabs.filter(([id]) => !moved.includes(id)) }))
/** The two work pages come first, and the tasks move up to them. */
const creative = (id: ProjectModeId, work: WorkArea) => ({
  ...all(id),
  home: work.one,
  groups: [
    group('projectActivity', work.one, work.all, 'home', 'running', 'agentTerminals', 'tasks'),
    ...rest('tasks'),
  ],
  pages: { [work.one]: Work, [work.all]: Work },
  work,
})

export const modes: Record<ProjectModeId, ProjectMode> = {
  generic: { ...all('generic'), icon: Folder },
  software: {
    ...all('software'),
    icon: CodeXml,
    groups: [group('projectActivity', 'home', 'running', 'agentTerminals', 'files'), ...rest('files')],
  },
  images: {
    ...creative('images', {
      kind: 'picture',
      one: 'artboard',
      all: 'gallery',
      View: part(() =>
        import('../features/work/views/Picture').then((m) => m.Picture),
      ) as WorkArea['View'],
    }),
    icon: Image,
  },
  video: {
    ...creative('video', {
      kind: 'video',
      one: 'screening',
      all: 'shots',
      View: part(() => import('../features/work/views/Film').then((m) => m.Film)) as WorkArea['View'],
    }),
    icon: Clapperboard,
  },
  writing: {
    ...creative('writing', {
      kind: 'text',
      one: 'draft',
      all: 'changes',
      View: part(() =>
        import('../features/work/views/Script').then((m) => m.Script),
      ) as WorkArea['View'],
    }),
    icon: PenLine,
  },
}

/** The type of a project. One without a type, or with one that this version does not know, is generic. */
export const modeFor = (a?: { mode?: string }) => modes[modeOf(a?.mode)]
/** All tabs in the order of the strip, which is also the one of the keyboard and of the search. */
export const tabsOf = (mode: ProjectMode) => mode.groups.flatMap((group) => group.tabs)
/** What somebody sees first in such a project, for the cards of the setup. */
export const firstTabs = (mode: ProjectMode) => mode.groups[0].tabs

const areas = Object.values(modes).flatMap((mode) => mode.work ?? [])
/**
 * The same page in a project of this type. A work page that it does not have becomes its own one, or the
 * Overview. All others are in every project, so they stay.
 */
export function pageIn(mode: ProjectMode, page: AgentPage): AgentPage {
  if (mode.pages?.[page]) return page
  const area = areas.find((x) => x.one === page || x.all === page)
  if (!area) return page
  return mode.work ? mode.work[area.one === page ? 'one' : 'all'] : 'home'
}
