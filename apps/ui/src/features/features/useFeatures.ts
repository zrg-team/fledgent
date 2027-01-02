import { loadsOnDemand, usesFreehand } from '@fledgent/contracts'
import { Hand, ListChecks, Mails, PackageOpen, type LucideIcon } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { useChosen } from '../grow/chosen'
import { decide } from '../messages/store'
import { useTaskSettings } from '../tasks/location'

export type Feature = {
  id: 'onDemand' | 'freehand' | 'tasks' | 'messages'
  icon: LucideIcon
  name: string
  /** What the project gets with it. */
  about: string
  /** The same in a few words, for a list. */
  brief: string
  /** What is better with it, and what to know before. */
  points?: { good: string[]; limits: string[] }
  /** Missing while nobody knows yet. */
  on?: boolean
  busy: boolean
  /** Why it could not be changed. */
  problem?: string
  set: (on: boolean) => void
}

/**
 * The optional parts of a project. Each has a switch and a setting of its own, and works without the
 * others. The Features page, Auto learn and the Overview show this one list, so a new part gets its
 * switch everywhere.
 */
export function useFeatures({ a, send }: Ctx): Feature[] {
  const { t } = useI18n()
  const demand = useSwitch(a.id + ' onDemand', loadsOnDemand(a), (enabled) =>
      send({ op: 'onDemand', enabled }),
    ),
    freehand = useSwitch(a.id + ' freehand', usesFreehand(a), (enabled) =>
      send({ op: 'freehand', enabled }),
    ),
    messages = useSwitch(a.id + ' messages', !!a.settings.messages, (enabled) =>
      decide(send({ op: 'messages', enabled })),
    )
  const tasks = useTaskSettings(a.id)
  return [
    {
      id: 'onDemand',
      icon: PackageOpen,
      name: t('features.demand'),
      about: t('features.demandAbout'),
      brief: t(demand.on ? 'features.demandOn' : 'features.demandOff'),
      points: {
        good: [t('features.demandGood'), t('features.demandSafe')],
        limits: [t('features.demandLimit')],
      },
      ...demand,
    },
    {
      id: 'freehand',
      icon: Hand,
      name: t('features.freehand'),
      about: t('features.freehandAbout'),
      brief: t(freehand.on ? 'features.freehandOn' : 'features.freehandOff'),
      points: {
        good: [t('features.freehandGood')],
        limits: [t('features.freehandRisk'), t('features.freehandLimit')],
      },
      ...freehand,
    },
    {
      id: 'tasks',
      icon: ListChecks,
      name: t('app.page_tasks'),
      about: t('tasks.setUpBody'),
      brief: t('tasks.settingsHint'),
      on: tasks.value && tasks.enabled,
      busy: tasks.busy,
      problem: tasks.error && !tasks.value ? t('tasks.readError') : tasks.error,
      // It comes back with the folder that it had last. An unread setting is only read again.
      set: (on) => void tasks.apply(tasks.value && (on ? tasks.destination : { mode: 'off' })),
    },
    {
      id: 'messages',
      icon: Mails,
      name: t('messages.name'),
      about: t('messages.about'),
      brief: t(messages.on ? 'messages.on' : 'messages.off'),
      points: { good: [t('messages.good')], limits: [t('messages.plan'), t('messages.word')] },
      ...messages,
    },
  ]
}
/** It moves at once, and back when the change fails. */
function useSwitch(key: string, saved: boolean, save: (on: boolean) => Promise<unknown>) {
  const [pending, choose] = useChosen(key)
  async function set(on: boolean) {
    choose(on)
    try {
      await save(on)
    } finally {
      choose(undefined)
    }
  }
  return { on: pending ?? saved, busy: pending !== undefined, set: (on: boolean) => void set(on) }
}
/** How many of them are on, of all. */
export const countOn = (list: Feature[]) => ({ on: list.filter((f) => f.on).length, all: list.length })
