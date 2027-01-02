import { useTaskLocation } from '../features/tasks/location'
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react'
import type { Live, View } from '@fledgent/contracts'
import { grownCount } from '../features/grown/growing'
import type { Running } from '../features/terminals/own'
import { useI18n } from '../i18n/I18nProvider'
import { part, warm } from '../lib/part'
import { modeFor, tabsOf } from './modes'
import { panelId, tabId, type AgentTab, type Tab, type TabGroup } from './tabs'

const TaskSetup = part(
  () => import('../features/tasks/TaskSetup').then((m) => m.TaskSetup),
  'taskSetup',
)

/** A number next to the name of a tab. `ask` and `live` are about this moment. */
type Count = { count: number; tone?: 'live' | 'ask'; says?: string }

export function AgentTabs({
  a,
  live,
  sessions,
  approvals = 0,
  chosen,
  choose,
}: {
  a: View
  approvals?: number
  /** What runs in the folder now, once that is known. */
  live?: Live
  /** Those that run now, in the app and in other windows. */
  sessions: Running
  /** Absent on a page that opens from the icons at the top right. */
  chosen?: AgentTab
  choose: (page: AgentTab | 'settings') => void
}) {
  const { t } = useI18n()
  const shortcuts = useRef<HTMLDivElement>(null)
  // Arrow keys can change the target while the pointer stays over a different tab.
  const [keyboard, setKeyboard] = useState(false)
  useEffect(() => {
    const rail = shortcuts.current!
    if (rail.scrollWidth > rail.clientWidth) {
      rail.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }, [chosen])
  const inState = (state: string) => live?.sessions.filter((s) => s.state === state).length ?? 0
  const waiting = Math.max(approvals, inState('waiting')),
    working = inState('working')
  const counts: Partial<Record<AgentTab, Count>> = {
    agentTerminals: {
      count: sessions.count,
      tone: sessions.waiting ? 'ask' : 'live',
      says: [
        !!sessions.waiting && t('terminals.count_waiting', { count: sessions.waiting }),
        t('terminals.running', { count: sessions.count }),
      ]
        .filter(Boolean)
        .join(' · '),
    },
    running: { count: waiting || working, tone: waiting ? 'ask' : 'live' },
    grown: { count: grownCount(a, t) },
  }
  const [settingUp, setUp] = useState(false)
  const [unread, miss] = useState('')
  const missed = useCallback((failed: boolean) => miss(failed ? a.id : ''), [a.id])
  const location = useTaskLocation(a.id, missed)
  const tasksOff = location?.mode === 'off'
  function open(id: AgentTab) {
    if (id !== 'tasks') return choose(id)
    if (tasksOff) return setUp(true)
    // The settings say why the folder can not be read, and try it again.
    choose(!location && unread === a.id ? 'settings' : id)
  }
  const hasApps = chosen === 'agentApps' || !!a.policy.apps?.length
  const mode = modeFor(a)
  const entry = chosen ?? tabsOf(mode)[0][0]
  /** Arrow keys move between the tabs. Enter opens one, because a page can take a moment. */
  function move(e: KeyboardEvent<HTMLDivElement>) {
    const tabs = [...e.currentTarget.querySelectorAll('button')]
    const at = tabs.indexOf(e.target as HTMLButtonElement)
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key]
    if (at < 0 || to === undefined) return
    e.preventDefault()
    tabs[(to + tabs.length) % tabs.length].focus()
  }
  function tab([id, Icon]: Tab, context: string) {
    const name = t(`app.page_${id}`)
    const detail = t(`app.tab_${id}`)
    const { count, tone, says } = counts[id] ?? {}
    // It is dimmed and can still be selected, because that is how it is set up.
    const off = id === 'tasks' && tasksOff
    const more = off ? t('common.notEnabled') : count && (says || count)
    return (
      <button
        key={id}
        id={tabId(id)}
        role="tab"
        data-off={off || undefined}
        data-tip={off ? t('tasks.tasksIsOff') : undefined}
        data-tip-detail={off ? t('tasks.setUpHint') : undefined}
        aria-haspopup={off ? 'dialog' : undefined}
        aria-label={more ? name + ' · ' + more : name}
        aria-description={off ? t('tasks.setUpHint') : detail + ' · ' + context}
        aria-selected={id === chosen}
        aria-controls={panelId}
        tabIndex={id === entry ? 0 : -1}
        onPointerEnter={() => warm(off ? 'taskSetup' : id)}
        onClick={() => open(id)}
      >
        <Icon />
        <span className="tabWord">
          <span>{name}</span>
        </span>
        {!!count && (
          <span className="count" data-tone={tone} aria-hidden="true">
            {count}
          </span>
        )}
      </button>
    )
  }
  function group({ name, tabs }: TabGroup) {
    const visible = tabs.filter(([id]) => id !== 'agentApps' || hasApps)
    if (!visible.length) return null
    const title = t(`app.${name}`)
    const purpose = t(`app.group_${name}`)
    return (
      <div
        key={name}
        className="tabGroup"
        role="presentation"
        data-section={name}
        data-tip={title}
        data-tip-detail={purpose}
        data-tip-list={visible.map(([id]) => t(`app.page_${id}`)).join('  ·  ')}
      >
        {visible.map((item) => tab(item, title + ' · ' + purpose))}
      </div>
    )
  }
  return (
    <div
      className="agentTabs"
      // With so many names in the first group, only the pages of the work keep theirs where it is narrow.
      data-many={mode.groups[0].tabs.length > 4 || undefined}
      role="tablist"
      aria-label={t('app.toolsOf', { name: a.name })}
      onKeyDown={move}
    >
      {group(mode.groups[0])}
      <div
        ref={shortcuts}
        className="tabShortcuts"
        role="presentation"
        data-keyboard={keyboard}
        onFocus={(e) => setKeyboard(e.target.matches(':focus-visible'))}
        onPointerMove={keyboard ? () => setKeyboard(false) : undefined}
        onTransitionEnd={(e) => {
          // A keyboard or pointer target at the end of a narrow row can grow past its edge.
          if (e.propertyName !== 'max-width') return
          const label = e.target as HTMLElement
          if (label.offsetWidth && e.currentTarget.scrollWidth > e.currentTarget.clientWidth) {
            label.closest('button')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          }
        }}
      >
        {mode.groups.slice(1).map(group)}
      </div>
      {settingUp && <TaskSetup id={a.id} close={() => setUp(false)} done={() => choose('tasks')} />}
    </div>
  )
}
