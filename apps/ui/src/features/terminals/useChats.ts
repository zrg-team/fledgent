import type { SearchedSession } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useEffect, useRef, useState } from 'react'
import { terminal } from '../../services/api'
import { nameOfWhich, type Which } from './useEarlier'

/** The next letter mostly comes sooner than this. */
const settle = 250
/** It looks on by itself until it has this many. After that only when the reader wants more. */
const enough = 30

type Chats = {
  /** What it is about. The old answer stays until the first part of the new one is here. */
  text: string
  list: SearchedSession[]
  looked: number
  total: number
  next: number | null
}
/** One letter would be everywhere. In some languages it is a word. */
export const isWord = (text: string) => text.length > 1 || /[^\x00-\u024f]/.test(text)

/** Finds words in the conversations of all sessions, or of some of them, one part after the other. */
export function useChats(text: string, which: Which) {
  const wanted = isWord(text.trim()) ? text.trim() : ''
  const [chats, setChats] = useState<Chats>(),
    [asking, setAsking] = useState(false),
    [problem, fail] = useState<Text>('')
  const more = useRef(() => {})
  useEffect(() => {
    let current = true,
      busy = false,
      now: Chats = { text: wanted, list: [], looked: 0, total: 0, next: 0 }
    more.current = () => {}
    fail('')
    if (!wanted) {
      setChats(undefined)
      return setAsking(false)
    }
    setAsking(true)
    async function look(least: number) {
      if (busy) return
      busy = true
      setAsking(true)
      try {
        while (current && now.next !== null && now.list.length < least) {
          const part = await terminal.search({ ...which, text: wanted, from: now.next })
          if (!current) return
          now = { ...now, ...part, list: [...now.list, ...part.list] }
          setChats(now)
        }
      } catch (e) {
        if (current) fail(toText(e))
      }
      busy = false
      if (current) setAsking(false)
    }
    const timer = window.setTimeout(() => {
      more.current = () => void look(now.list.length + 1)
      void look(enough)
    }, settle)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [wanted, nameOfWhich(which)])
  return {
    chats: wanted ? chats : undefined,
    searched: !!wanted,
    asking,
    problem,
    more: () => more.current(),
  }
}
