import type { Matches, TerminalAsk } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useEffect, useMemo, useState } from 'react'
import { terminal } from '../../services/api'
import type { Source } from './source'
import { isWord } from './useChats'

export type Speaker = NonNullable<Extract<TerminalAsk, { op: 'terminalFind' }>['role']>
type Reply = { query: string; role?: Speaker; found?: Matches; problem?: Text }

/** Browse the conversation without a query. Restrict by speaker before the engine limits the list. */
export function useHits({ client, key, task }: Source, text: string, speaker: Speaker, tools: boolean) {
  const [reply, setReply] = useState<Reply>()
  const wanted = text.trim()
  const query = wanted && !isWord(wanted) ? '' : JSON.stringify([client, key, task, wanted, tools])
  // Switching speakers is instant when the entire message list fits in one response.
  // Otherwise the engine must filter before it keeps the newest matches.
  const same = reply?.query === query ? reply : undefined
  const all = same?.role === 'messages' ? same.found : undefined
  const complete = all && all.count === all.hits.length
  const role = complete ? 'messages' : wanted && speaker === 'messages' ? undefined : speaker
  useEffect(() => {
    if (!query) return
    let current = true
    const timer = window.setTimeout(
      async () => {
        try {
          const found = await terminal.find({ client, key, task, text: wanted, role, tools })
          if (current) setReply({ query, role, found })
        } catch (e) {
          if (current) setReply({ query, role, problem: toText(e) })
        }
      },
      wanted ? 180 : 0,
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query, role])
  const active = same?.role === role ? same : undefined
  const found = useMemo(() => {
    if (!complete || speaker === 'messages') return active?.found
    const hits = all.hits.filter((hit) => hit.kind === speaker)
    return { hits, count: hits.length }
  }, [active, speaker, all, complete])
  return { found, asking: !!query && !active, problem: active?.problem }
}
