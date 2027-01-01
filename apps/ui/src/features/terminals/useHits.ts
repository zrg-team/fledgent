import type { Matches, TerminalAsk } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useEffect, useState } from 'react'
import { terminal } from '../../services/api'
import type { Source } from './source'
import { isWord } from './useChats'

export type Speaker = NonNullable<Extract<TerminalAsk, { op: 'terminalFind' }>['role']>
type Reply = { query: string; found?: Matches; problem?: Text }

/** Search only after a word is entered. The engine filters by speaker before limiting the results. */
export function useHits({ client, key, task }: Source, text: string, speaker: Speaker, tools: boolean) {
  const [reply, setReply] = useState<Reply>()
  const wanted = text.trim()
  const role = speaker === 'messages' ? undefined : speaker
  const query = isWord(wanted) ? JSON.stringify([client, key, task, wanted, role, tools]) : ''
  useEffect(() => {
    if (!query) return
    let current = true
    const timer = window.setTimeout(async () => {
      try {
        const found = await terminal.find({ client, key, task, text: wanted, role, tools })
        if (current) setReply({ query, found })
      } catch (e) {
        if (current) setReply({ query, problem: toText(e) })
      }
    }, 180)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query])
  const active = reply?.query === query ? reply : undefined
  return {
    hasQuery: !!query,
    asking: !!query && !active,
    found: active?.found,
    problem: active?.problem,
  }
}
