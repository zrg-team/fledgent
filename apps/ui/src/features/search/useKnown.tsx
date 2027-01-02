import type { View } from '@fledgent/contracts'
import { languages, locales } from '@fledgent/i18n'
import {
  Blocks,
  Brain,
  Cable,
  ChartNoAxesCombined,
  ChartNoAxesColumn,
  Code,
  FolderPlus,
  GraduationCap,
  Hand,
  HardDrive,
  Languages,
  LayoutGrid,
  ListChecks,
  Settings,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import type { AgentPage, MainPage } from '../../app/context'
import { modeFor, tabsOf } from '../../app/modes'
import { agentTools } from '../../app/tabs'
import type { useController } from '../../app/useController'
import { useI18n } from '../../i18n/I18nProvider'
import { kitOf } from '../../lib/kit'
import { describe, serverTitle } from '../../lib/servers'
import { want, type Wanted } from '../../lib/wanted'
import { presetIds } from '../../theme/presets'
import { pairOf, setTheme, useTheme, type Choice } from '../../theme/store'
import { AgentAvatar } from '../agents/AgentAvatars'
import { appName } from '../apps/model'
import { usualNames } from '../guides/model'
import { allCommands } from '../library/commands'
import { installedOf } from '../mcp/items'
import { useTaskLocation } from '../tasks/location'
import { outsideMood } from '../terminals/list'
import { Mark, OutsideMark } from '../terminals/Mark'
import { keyOf, moodOf, nameOf, titleOf, type Mood } from '../terminals/model'
import type { Group } from './rank'

/** Something that the page knows by its name. The computer is only asked which of them fit. */
export type Known = {
  group: Group
  key: string
  /** Stands in front of the name: an icon, a figure or how a session is doing. */
  face: ReactNode
  text: string
  /** Stands right behind the name: what it is for, or where it is. */
  part?: string
  /** Stands at the end of the row. */
  note?: string
  /** Other words that find it. They are not shown. */
  also?: string
  run: () => void
}

const icons: Record<MainPage, LucideIcon> = {
  projects: LayoutGrid,
  terminals: SquareTerminal,
  machineMemory: Brain,
  apps: Blocks,
  machineProductivity: ChartNoAxesCombined,
  machineCosts: ChartNoAxesColumn,
  machineStorage: HardDrive,
  appSettings: Settings,
}
const themes: Choice[] = ['system', ...presetIds]
/** What needs the user first, and what has ended last. */
const order = (mood: Mood) => ['waiting', 'working'].indexOf(mood) + 1 || (mood === 'ended' ? 4 : 3)
export const gap = ' · '
export const says = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(gap)
/** A description can be long, and only its start is on the row. */
const start = (text?: string) => text?.slice(0, 160).replace(/\s+/g, ' ')

/** Everything that has a name: in the project `only`, or in the whole app. */
export function useKnown(app: ReturnType<typeof useController>, inAgent?: View, only = false) {
  const location = useTaskLocation(inAgent?.id)
  const { t, locale, setLocale } = useI18n()
  const { ctx } = app,
    { db, terminals, outside, go } = ctx
  const theme = useTheme()
  const agents = only && inAgent ? [inAgent] : db.agents
  const mine = (x: { agent?: string }) => !only || x.agent === inAgent?.id
  const projectOf = (id?: string) => (only ? undefined : db.agents.find((a) => a.id === id)?.name)

  const sessions = [
    ...terminals.list.filter(mine).map((x) => {
      const mood = moodOf(x)
      return {
        mood,
        key: x.id,
        face: <Mark x={x} mood={mood} />,
        text: nameOf(x),
        note: says(projectOf(x.agent), t(`terminals.mood_${mood}`)),
        run: () => ctx.openTerminal(x.id),
      }
    }),
    ...outside.list
      .filter((x) => !x.copy && mine(x))
      .map((x) => ({
        mood: outsideMood(x),
        key: keyOf(x),
        face: <OutsideMark x={x} />,
        text: titleOf(x),
        note: says(projectOf(x.agent), t('terminals.outside')),
        run: () => ctx.lookAt(x),
      })),
  ]
    .sort((a, b) => order(a.mood) - order(b.mood))
    .map(({ mood: _, ...x }): Known => ({ group: 'sessions', ...x }))
  const projects = db.agents.map((a): Known => {
    const { id, name, root } = a
    const face = <AgentAvatar id={id} />
    return { group: 'agents', key: id, face, text: name, note: root, run: () => app.openAgent(id) }
  })
  const acts: Known[] = [
    {
      ...{ group: 'do', key: 'session', face: <SquareTerminal />, text: t('terminals.newSession') },
      also: t('search.words_session'),
      note: only ? undefined : inAgent?.name,
      run: () => ctx.run(inAgent?.id),
    },
  ]
  if (!db.agents.length) acts.pop()
  if (!only)
    acts.push({
      ...{ group: 'do', key: 'add', face: <FolderPlus />, text: t('app.addAgent') },
      also: t('search.words_add'),
      note: t('projects.addHint'),
      run: app.startAdding,
    })
  const pages = (Object.keys(icons) as MainPage[]).map((id): Known => {
    const Icon = icons[id]
    const also = t(`search.words_${id}`)
    return {
      group: 'go',
      key: id,
      face: <Icon />,
      text: t(`app.page_${id}`),
      also,
      run: () => go(id),
    }
  })
  const here = inAgent
    ? [
        ...tabsOf(modeFor(inAgent)).filter(([id]) =>
          id === 'tasks'
            ? !!location && location.mode !== 'off'
            : id !== 'agentApps' || !!inAgent.policy.apps?.length,
        ),
        ['free', Hand] as const,
        ...agentTools,
      ].map(([id, Icon]): Known => {
        const text = t(id === 'settings' ? 'app.agentSettings' : `app.page_${id}`)
        const words = t(`search.words_${id}`)
        // Somebody can look for the instructions by the name of a file that a client reads.
        const also = id === 'instructions' ? [...usualNames, words].join(', ') : words
        return { group: 'here', key: id, face: <Icon />, text, also, run: () => go(id) }
      })
    : []
  const looks = [
    ...themes.map((choice): Known => {
      const { base, accent } = pairOf({ choice })
      return {
        ...{ group: 'theme', key: choice, text: t(`theme.name_${choice}`) },
        face: <i className="swatch" style={{ '--a': base, '--b': accent } as CSSProperties} />,
        note: says(t('theme.title'), theme.choice === choice ? t('search.inUse') : ''),
        run: () => setTheme({ choice }),
      }
    }),
    ...locales.map(
      (l): Known => ({
        ...{ group: 'theme', key: l, face: <Languages />, text: languages[l].name },
        note: says(t('common.language'), l === locale ? t('search.inUse') : ''),
        run: () => setLocale(l),
      }),
    ),
  ]

  /** What an agent knows and can use. `shared` is there for every project, so it is listed once. */
  function knows(a: View) {
    const row = (
      kind: 'skill' | 'server' | 'rule' | 'command' | 'app',
      [id, text, part]: [id: string, text: string, part?: string],
      Icon: LucideIcon,
      run: () => void,
      shared = false,
    ): Known => ({
      ...{ group: 'knows', face: <Icon />, text, part: start(part), run },
      key: [kind, shared ? '' : a.id, id].join(':'),
      note: says(t(`search.note_${kind}`), shared ? undefined : projectOf(a.id)),
    })
    const to =
      <K extends keyof Wanted>(page: AgentPage, what: K, which: Wanted[K]) =>
      () => {
        app.openAgent(a.id, page)
        want(what, which)
      }
    return [
      ...kitOf(a).skills.map((s) =>
        row(
          'skill',
          [s.id, s.name, s.description],
          GraduationCap,
          to('skills', 'skill', s.id),
          s.scope === 'user',
        ),
      ),
      ...installedOf(a.freehand?.routes ?? []).map((r) =>
        row(
          'server',
          [r.key, serverTitle(r, t), describe(r, t)],
          Cable,
          to('mcp', 'server', r.key),
          r.scope === 'user',
        ),
      ),
      ...a.policy.rules.map((n) => row('rule', [n.id, n.text], ListChecks, to('library', 'rule', n.id))),
      ...allCommands(a).map((c) =>
        row('command', [c.id, c.command], Code, to('library', 'command', c.id)),
      ),
      ...(a.policy.apps ?? []).map((x) =>
        row('app', [x.id, appName(x.id, t)], Blocks, () => app.openAgent(a.id, 'agentApps')),
      ),
    ]
  }
  // What all projects share opens in the one that is open.
  const first = agents.toSorted((a, b) => Number(b === inAgent) - Number(a === inAgent))
  const known = new Map<string, Known>()
  for (const x of first.flatMap(knows)) if (!known.has(x.key)) known.set(x.key, x)
  return { sessions, projects, acts, pages, here, looks, knows: [...known.values()] }
}
