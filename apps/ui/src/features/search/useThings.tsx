import { hasWords, wordsOf } from '@fledgent/contracts'
import { languages, locales } from '@fledgent/i18n'
import {
  Blocks,
  Brain,
  ChartNoAxesColumn,
  FolderPlus,
  HardDrive,
  Languages,
  LayoutGrid,
  PencilLine,
  Settings,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { isMain, type MainPage } from '../../app/context'
import { agentTabs, agentTools } from '../../app/tabs'
import type { useController } from '../../app/useController'
import { useI18n } from '../../i18n/I18nProvider'
import { presetIds } from '../../theme/presets'
import { pairOf, setTheme, useTheme, type Choice } from '../../theme/store'
import { AgentAvatar } from '../agents/AgentAvatars'
import { kindIcons } from '../memory/kinds'
import { goesOn, isEverywhere, placeOf } from '../memory/model'
import { askFor, useFound, useHome } from '../memory/store'
import { outsideMood } from '../terminals/list'
import { Mark, OutsideMark } from '../terminals/Mark'
import { keyOf, moodOf, nameOf, titleOf, type Mood } from '../terminals/model'
import { rank, type Known } from './rank'

export type Thing = Known & {
  key: string
  /** Stands in front of the name: an icon, a figure or how a session is doing. */
  face: ReactNode
  /** What it says where the words were found, if its name does not show them. */
  part?: string
  run: () => void
}

const icons: Record<MainPage, LucideIcon> = {
  projects: LayoutGrid,
  terminals: SquareTerminal,
  machineMemory: Brain,
  apps: Blocks,
  machineCosts: ChartNoAxesColumn,
  machineStorage: HardDrive,
  appSettings: Settings,
}
const themes: Choice[] = ['system', ...presetIds]
/** What needs the user first, and what has ended last. */
const order = (mood: Mood) => ['waiting', 'working'].indexOf(mood) + 1 || (mood === 'ended' ? 4 : 3)

/** At first the newest sessions, all agents and what can be done. With words, whatever fits them best. */
const atFirst = { sessions: 3, agents: 6 }
const most = 14
/** Memories are looked for in their whole text, so more words are better than a long list. */
const memories = 5

/** Everything in the app that a word can lead to. */
export function useThings(app: ReturnType<typeof useController>, text: string): Thing[] {
  const { t, locale, setLocale } = useI18n()
  const { ctx, page } = app,
    { db, terminals, outside, go } = ctx
  const theme = useTheme()
  const words = wordsOf(text)
  const agentOf = (id?: string) => db.agents.find((a) => a.id === id)?.name
  const says = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ')
  const inAgent = isMain(page) ? undefined : ctx.a
  const found = useFound(text, undefined, memories)?.list ?? [],
    // Most of them belong to a project of the app, whose name is known.
    known = (place: string) => isEverywhere(place) || db.agents.some((a) => a.id === place),
    { value: home } = useHome(found.some((m) => !known(m.place)))

  const sessions = [
    ...terminals.list.map((x) => {
      const mood = moodOf(x)
      return {
        mood,
        key: x.id,
        face: <Mark x={x} mood={mood} />,
        text: nameOf(x),
        note: says(agentOf(x.agent), t(`terminals.mood_${mood}`)),
        run: () => ctx.openTerminal(x.id),
      }
    }),
    ...outside.list
      .filter((x) => !x.copy)
      .map((x) => ({
        mood: outsideMood(x),
        key: keyOf(x),
        face: <OutsideMark x={x} />,
        text: titleOf(x),
        note: says(agentOf(x.agent), t('terminals.outside')),
        run() {
          terminals.look({ kind: 'outside', name: keyOf(x) })
          go('terminals')
        },
      })),
  ]
    .sort((a, b) => order(a.mood) - order(b.mood))
    .map(({ mood: _, ...x }): Thing => ({ group: 'sessions', ...x }))
  const agents = db.agents.map((a): Thing => {
    const { id, name, root } = a
    const face = <AgentAvatar id={id} />
    return { group: 'agents', key: id, face, text: name, note: root, run: () => app.openAgent(id) }
  })
  const acts: Thing[] = [
    {
      ...{ group: 'do', key: 'session', face: <SquareTerminal />, text: t('terminals.newSession') },
      note: inAgent?.name,
      run: () => ctx.run(inAgent?.id),
    },
    {
      ...{ group: 'do', key: 'add', face: <FolderPlus />, text: t('app.addAgent') },
      note: t('projects.addHint'),
      run: app.startAdding,
    },
  ]
  if (!db.agents.length) acts.shift()
  const pages = (Object.keys(icons) as MainPage[]).map((id): Thing => {
    const Icon = icons[id]
    return { group: 'go', key: id, face: <Icon />, text: t(`app.page_${id}`), run: () => go(id) }
  })
  if (!words.length)
    return [
      ...sessions.slice(0, atFirst.sessions),
      ...agents.slice(0, atFirst.agents),
      ...acts,
      ...pages,
    ]

  const here = inAgent
    ? [
        ...agentTabs.filter(([id]) => id !== 'agentApps' || !!inAgent.policy.apps?.length),
        ...agentTools,
      ].map(([id, Icon]): Thing => {
        const text = t(id === 'settings' ? 'app.agentSettings' : `app.page_${id}`)
        return { group: 'here', key: id, face: <Icon />, text, run: () => go(id) }
      })
    : []
  const looks = [
    ...themes.map((choice): Thing => {
      const { base, accent } = pairOf({ choice })
      return {
        ...{ group: 'theme', key: choice, text: t(`theme.name_${choice}`) },
        face: <i className="swatch" style={{ '--a': base, '--b': accent } as CSSProperties} />,
        note: says(t('theme.title'), theme.choice === choice ? t('search.inUse') : ''),
        run: () => setTheme({ choice }),
      }
    }),
    ...locales.map(
      (l): Thing => ({
        ...{ group: 'theme', key: l, face: <Languages />, text: languages[l].name },
        note: says(t('common.language'), l === locale ? t('search.inUse') : ''),
        run: () => setLocale(l),
      }),
    ),
  ]
  const own = (m: { place: string }) => Number(m.place === inAgent?.id)
  const remembered = found
    .toSorted((x, y) => own(y) - own(x))
    .map((m): Thing => {
      const Icon = kindIcons[m.kind]
      return {
        ...{ group: 'memory', key: m.id, face: <Icon />, text: m.title },
        part: hasWords(m.title, words) ? undefined : goesOn(m.title, m.part),
        note: placeOf(m.place, home?.places, db, t),
        run() {
          askFor({ open: m.id })
          go(own(m) ? 'memory' : 'machineMemory')
        },
      }
    })
  // One word is something to look for. More of them can be something to remember.
  const said = text.trim()
  const keep: Thing[] =
    words.length > 1
      ? [
          {
            ...{ group: 'keep', key: 'keep', face: <PencilLine /> },
            ...{ text: t('search.remember', { text: said }), note: t('search.rememberHint') },
            run() {
              askFor({ write: said })
              go(inAgent ? 'memory' : 'machineMemory')
            },
          },
        ]
      : []
  return [
    ...rank([...sessions, ...agents, ...acts, ...pages, ...here, ...looks], words, most),
    ...remembered,
    ...keep,
  ]
}
