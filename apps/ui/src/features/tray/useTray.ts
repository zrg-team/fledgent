import type { AgentTerminal } from '@fledgent/contracts'
import { useEffect, useRef } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { trays } from '../../services/api'
import type { Notice } from '../notices/model'
import { titleOf, waits } from '../update/model'
import { useUpdate } from '../update/store'
import { newsOf, type TrayNews } from './model'
import { loginChoice, useTrayChoices } from './store'

type Agents = { id: string; name: string }[]
/** Tells the icon beside the clock how things stand, and opens the session that somebody selects there. */
export function useTray(
  ready: boolean,
  list: AgentTerminal[],
  agents: Agents,
  notices: Notice[],
  open: (id: string) => void,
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
      ...newsOf(list, agents, t),
      ...{ update, notify: choices.notify, login: loginChoice() },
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
  // The list is a new one after every look, so this also notices when a page inside of this one loses
  // the keyboard, which has no event here.
  useEffect(() => send(), [ready, list, agents, update, choices, t])

  // The sessions tell about themselves, see `news.rs`.
  const [latest] = notices
  useEffect(() => {
    if (!latest || latest.topic?.startsWith('terminal:') || document.hasFocus()) return
    const title = agents.find((a) => a.id === latest.id)?.name ?? 'Fledgent'
    send({ title, body: latest.say(t) })
  }, [latest?.key])

  useEffect(() => {
    if (!on) return
    const look = () => now.current.send(),
      chosen = (event: Event) => now.current.open((event as CustomEvent<string>).detail)
    const all = [
      ['focus', look],
      ['blur', look],
      ['tray', chosen],
    ] as const
    for (const [name, hear] of all) addEventListener(name, hear)
    return () => {
      for (const [name, hear] of all) removeEventListener(name, hear)
    }
  }, [on])
}
