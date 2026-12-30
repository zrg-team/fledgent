import { type KeyboardEvent, useEffect, useRef } from 'react'
import type { Live, View } from '@fledgent/contracts'
import { grownCount } from '../features/grown/growing'
import type { Running } from '../features/terminals/own'
import { useI18n } from '../i18n/I18nProvider'
import { warm } from '../lib/part'
import { agentTabs, panelId, resources, tabId, type AgentTab } from './tabs'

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
  // An agent without an app has nothing to show there. The main menu has the apps to choose from.
  const shown = agentTabs.filter(
    ([id]) => id !== 'agentApps' || id === chosen || !!a.policy.apps?.length,
  )
  // A page that opens from the header has no tab here, and the Tab key still has to get in.
  const entry = chosen ?? shown[0][0]
  /** Arrow keys move between the tabs. Enter opens one, because a page can take a moment. */
  function move(e: KeyboardEvent<HTMLDivElement>) {
    const tabs = [...e.currentTarget.querySelectorAll('button')]
    const at = tabs.indexOf(e.target as HTMLButtonElement)
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key]
    if (at < 0 || to === undefined) return
    e.preventDefault()
    tabs[(to + tabs.length) % tabs.length].focus()
  }
  const tab = ([id, Icon]: (typeof agentTabs)[number]) => {
    const { count, tone, says } = counts[id] ?? {}
    return (
      <button
        key={id}
        id={tabId(id)}
        role="tab"
        aria-selected={id === chosen}
        aria-controls={panelId}
        tabIndex={id === entry ? 0 : -1}
        onPointerEnter={() => warm(id)}
        onClick={() => choose(id)}
      >
        <Icon />
        {t(`app.page_${id}`)}
        {!!count && (
          <span className="count" data-tone={tone} title={says} aria-label={says}>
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
      {shown.map((item) =>
        item[0] === 'results' ? (
          <div key="resources" className="resourceTabs" role="group" aria-label={t('app.resources')}>
            <span>{t('app.resources')}</span>
            {shown.filter(([id]) => id in resources).map(tab)}
          </div>
        ) : item[0] in resources ? null : (
          tab(item)
        ),
      )}
    </div>
  )
}
