import { useTaskLocation } from '../features/tasks/location'
import { type KeyboardEvent, useEffect, useRef } from 'react'
import type { Live, View } from '@fledgent/contracts'
import { grownCount } from '../features/grown/growing'
import type { Running } from '../features/terminals/own'
import { useI18n } from '../i18n/I18nProvider'
import { warm } from '../lib/part'
import { agentTabs, panelId, tabGroups, tabId, type AgentTab } from './tabs'

/** A number next to the name of a tab. `ask` and `live` are about this moment. */
type Count = { count: number; tone?: 'live' | 'ask'; says?: string }

export function AgentTabs({
  a,
  live,
  sessions,
  chosen,
  choose,
}: {
  a: View
  /** What runs in the folder now, once that is known. */
  live?: Live
  /** Those that run now, in the app and in other windows. */
  sessions: Running
  /** Absent on a page that opens from the icons at the top right. */
  chosen?: AgentTab
  choose: (tab: AgentTab) => void
}) {
  const { t } = useI18n()
  // On a narrow page not all of them can be seen, and a page also opens from other places.
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    strip.current!.querySelector('[aria-selected="true"]')?.scrollIntoView({
      block: 'nearest',
      inline: 'center',
    })
  }, [chosen])
  const inState = (state: string) => live?.sessions.filter((s) => s.state === state).length ?? 0
  const waiting = inState('waiting'),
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
  const location = useTaskLocation(a.id)
  const hasApps = chosen === 'agentApps' || !!a.policy.apps?.length
  const entry = chosen ?? agentTabs[0][0]
  /** Arrow keys move between the tabs. Enter opens one, because a page can take a moment. */
  function move(e: KeyboardEvent<HTMLDivElement>) {
    const tabs = [...e.currentTarget.querySelectorAll('button')]
    const at = tabs.indexOf(e.target as HTMLButtonElement)
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key]
    if (at < 0 || to === undefined) return
    e.preventDefault()
    tabs[(to + tabs.length) % tabs.length].focus()
  }
  function tab([id, Icon]: (typeof agentTabs)[number], group: string) {
    if (id === 'tasks' && (!location || location.mode === 'off')) return null
    if (id === 'agentApps' && !hasApps) return null
    const name = t(`app.page_${id}`)
    const detail = t(`app.tab_${id}`)
    const { count, tone, says } = counts[id] ?? {}
    return (
      <button
        key={id}
        id={tabId(id)}
        role="tab"
        data-tip={name}
        data-tip-group={group === name ? undefined : group}
        data-tip-detail={says || detail}
        aria-label={count ? name + ' · ' + (says || count) : name}
        aria-description={group === name ? detail : group + ' · ' + detail}
        aria-selected={id === chosen}
        aria-controls={panelId}
        tabIndex={id === entry ? 0 : -1}
        onPointerEnter={() => warm(id)}
        onClick={() => choose(id)}
      >
        <Icon />
        <span className="tabWord">{name}</span>
        {!!count && (
          <span className="count" data-tone={tone} aria-hidden="true">
            {count}
          </span>
        )}
      </button>
    )
  }
  return (
    <div
      className="agentTabs"
      ref={strip}
      role="tablist"
      aria-label={t('app.toolsOf', { name: a.name })}
      onKeyDown={move}
    >
      {tabGroups.map(({ name, tabs }) => {
        const label = t(`app.${name}`)
        return (
          <div key={name} className="tabGroup" role="presentation" data-section={name}>
            {tabs.map((item) => tab(item, label))}
          </div>
        )
      })}
    </div>
  )
}
