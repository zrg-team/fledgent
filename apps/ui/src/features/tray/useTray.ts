import type { AgentTerminal, ChatActivity } from '@fledgent/contracts'
import { useEffect, useRef } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { trays } from '../../services/api'
import type { Notice } from '../notices/model'
import { titleOf, waits } from '../update/model'
import { useUpdate } from '../update/store'
import { newsOf, type TrayNews } from './model'
import { startChoices, useTrayChoices } from './store'

/** How often to look whether a page inside of this one still has the keyboard. */
const inside = 2000

type Agents = { id: string; name: string }[]
/** Tells the icon beside the clock how things stand, and opens the session that somebody selects there. */
export function useTray(
  ready: boolean,
  list: AgentTerminal[],
  agents: Agents,
  notices: Notice[],
  open: (id: string) => void,
  chats: ChatActivity[],
) {
  const { t } = useI18n()
  const choices = useTrayChoices(),
    news = useUpdate(),
    on = trays.able && choices.tray
  const update = news && waits(news) ? titleOf(news, t) : undefined

  const last = useRef('')
  function send(told?: TrayNews['told']) {
    if (!on) last.current = ''
    if (!on || !ready) return
    const next: TrayNews = {
      ...newsOf(list, agents, t, chats),
      ...{ update, notify: choices.notify, ...startChoices() },
      seen: document.hasFocus(),
    }
    // Only what is different is worth a word. Most looks at the sessions find nothing new.
    const text = JSON.stringify(next)
    if (text === last.current && !told) return
    last.current = text
    // Without an icon everything else works as before.
    void trays.tell({ ...next, told }).catch(() => {})
  }
  const now = useRef({ send, open })
  now.current = { send, open }
  useEffect(() => send(), [ready, list, agents, update, choices, t, chats])

  // The sessions tell about themselves, see `news.rs`.
  const [latest] = notices
  useEffect(() => {
    if (!latest || latest.topic?.startsWith('terminal:') || document.hasFocus()) return
    const title = agents.find((a) => a.id === latest.id)?.name ?? 'Fledgent'
    send({ title, body: latest.say(t) })
  }, [latest?.key])

  useEffect(() => {
    if (!on) return
    let timer = 0
    const look = () => {
        now.current.send()
        clearTimeout(timer)
        // A page inside of this one can have the keyboard. Nobody tells when that goes to another window.
        if (document.hasFocus() && document.activeElement instanceof HTMLIFrameElement)
          timer = window.setTimeout(look, inside)
      },
      // The keyboard only arrives inside after this event.
      left = () => (timer = window.setTimeout(look)),
      chosen = (event: Event) => now.current.open((event as CustomEvent<string>).detail)
    const all = [
      ['focus', look],
      ['blur', left],
      ['tray', chosen],
    ] as const
    for (const [name, hear] of all) addEventListener(name, hear)
    return () => {
      clearTimeout(timer)
      for (const [name, hear] of all) removeEventListener(name, hear)
    }
  }, [on])
}
