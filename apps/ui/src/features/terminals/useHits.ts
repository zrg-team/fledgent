import type { Matches } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useEffect, useState } from 'react'
import { terminal } from '../../services/api'
import type { Source } from './source'
import { isWord } from './useChats'

/** The next letter mostly comes sooner than this. */
const settle = 180

/** Where the words of `text` are in a conversation. The old hits stay until the new ones are here. */
export function useHits({ client, key, agent, task }: Source, text: string, tools: boolean) {
  const [found, setFound] = useState<Matches>(),
    [asking, setAsking] = useState(false),
    [problem, fail] = useState<Text>('')
  const wanted = isWord(text.trim()) ? text.trim() : ''
  useEffect(() => {
    if (!wanted) {
      setFound(undefined)
      return setAsking(false)
    }
    let current = true
    setAsking(true)
    const timer = window.setTimeout(async () => {
      try {
        const next = await terminal.find({ client, key, task, text: wanted, tools })
        if (!current) return
        setFound(next)
        fail('')
      } catch (e) {
        if (current) fail(toText(e))
      }
      if (current) setAsking(false)
    }, settle)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [client, key, agent, task, wanted, tools])
  return { found, asking, problem }
}
