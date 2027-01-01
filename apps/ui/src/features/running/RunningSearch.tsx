import type { Live, LiveBuilds, LiveContainers, LiveService, LiveSource } from '@fledgent/contracts'
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { keyName } from '../../lib/keys'
import { useShared } from '../../lib/useSteady'
import { finder } from '../../services/api'
import type { Session } from './model'
import { searchNodes } from './searchNodes'
import {
  combine,
  explain,
  scopeOf,
  searchPlan,
  sourcesOf,
  similarNames,
  type Result,
  type Target,
} from './searchMatches'
import { useConversationMatches } from './useConversationMatches'

export type Matches = {
  query: string
  hits: Result[]
  current?: Result
  conversations: number
  choose: (id: string) => void
  rows: ReturnType<typeof explain>
}
type Reply = { query: string; hits: Target[]; allowed?: string[]; error?: boolean }
type Props = {
  root: string
  live: Live
  sessions: Session[]
  containers?: LiveContainers
  builds?: LiveBuilds
  services: LiveService[]
  source?: LiveSource
  show: (matches: Matches | undefined) => void
}

/** Typing changes only this field. The map receives ranked port IDs once the engine has replied. */
export const RunningSearch = memo(function RunningSearch({
  root,
  live,
  sessions,
  containers,
  builds,
  services,
  source,
  show,
}: Props) {
  const { t } = useI18n()
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [reply, setReply] = useState<Reply>()
  const [picked, pick] = useState<string>()
  const query = text.trim()
  const active = !!query
  const plan = useMemo(() => searchPlan(query), [query])

  const mapNeeded = active && (!plan.only || !!plan.filters)
  // No index while the field is empty. Changes to clocks and resource meters do not repeat a query.
  const nodes = useShared(
    useMemo(
      () =>
        mapNeeded ? searchNodes(root, live, sessions, t, { containers, builds, services, source }) : [],
      [mapNeeded, root, live, sessions, t, containers, builds, services, source],
    ),
  )
  const snapshot = useMemo(() => nodes.map(({ fields, parents }) => ({ fields, parents })), [nodes])
  useEffect(() => {
    if (!query) {
      setReply(undefined)
      return
    }
    let left = false
    const timer = window.setTimeout(async () => {
      try {
        const indices = plan.only ? [] : await finder.running({ text: query, nodes: snapshot })
        if (left) return
        // Resolve structured constraints in the same engine before reading any conversation.
        const scoped =
          plan.text && plan.filters
            ? await finder.running({ text: plan.filters, nodes: snapshot })
            : undefined
        if (left) return
        const hits = indices.map((i) => {
          const { id, session, task } = nodes[i]!
          return { id, session, task }
        })
        setReply({ query, hits, allowed: scoped && scopeOf(nodes, scoped) })
      } catch {
        if (!left) setReply({ query, hits: [], error: true })
      }
    }, 65)
    return () => {
      left = true
      clearTimeout(timer)
    }
  }, [nodes, snapshot, query, plan])

  const map = reply?.query === query ? reply : undefined
  const sources = useShared(
    useMemo(() => {
      if (!plan.text || (plan.filters && !map?.allowed)) return []
      return sourcesOf(sessions, map?.allowed && new Set(map.allowed))
    }, [plan, sessions, map?.allowed]),
  )
  const messages = useConversationMatches(plan.text, plan.tools, sources)
  const hits = useShared(combine(map?.hits ?? [], messages.hits))
  const at = Math.max(
    0,
    hits.findIndex((hit) => hit.id === picked),
  )
  // Light up the app as soon as it matches. Give the conversation reader a short head
  // start before moving the camera, so a second result doesn't immediately move it again.
  const provisional = !picked && messages.waiting && !!hits.length && !hits[at]?.message
  const [preview, setPreview] = useState('')
  useEffect(() => {
    if (!provisional) {
      setPreview('')
      return
    }
    const timer = window.setTimeout(() => setPreview(query), 300)
    return () => clearTimeout(timer)
  }, [provisional, query])
  const current = provisional && preview !== query ? undefined : hits[at]
  const conversations = messages.hits.length
  const terms = current && map?.hits.some((h) => h.id === current.id) ? query : plan.filters
  const exact = useShared(
    useMemo(() => (current && terms ? explain(nodes, current.id, terms) : []), [current, nodes, terms]),
  )
  const node =
    current && !current.message && !exact.length && terms
      ? nodes.find((n) => n.id === current.id)
      : undefined
  const [similar, setSimilar] = useState<{ node: typeof node; terms: string; rows: Matches['rows'] }>()
  useEffect(() => {
    if (!node) {
      setSimilar(undefined)
      return
    }
    const { text, names } = similarNames(node, terms)
    if (!text || !names.length) return
    let left = false
    void finder.names({ text, names: names.map(({ text }) => ({ text })), count: 1 }).then(([best]) => {
      if (!left && best) setSimilar({ node, terms, rows: [{ ...names[best.at], marks: best.marks }] })
    })
    return () => {
      left = true
    }
  }, [node, terms])
  const rows = node && similar?.node === node && similar.terms === terms ? similar.rows : exact
  const waiting = active && (!map || messages.waiting)
  const failed = !!map?.error || !!messages.failed
  const ready = active && (!!hits.length || (!waiting && !failed))
  useLayoutEffect(() => {
    show(ready ? { query, hits, current, rows, conversations, choose: pick } : undefined)
  }, [show, query, ready, hits, current, rows, conversations])
  useLayoutEffect(() => () => show(undefined), [show])
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'f') return
      if (document.querySelector('dialog[open], .popAt') || !input.current?.getClientRects().length)
        return
      if (e.target instanceof Element && e.target.closest('.rnPane')) return
      e.preventDefault()
      input.current.focus()
      input.current.select()
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [])

  const change = (value: string) => {
    setText(value)
    pick(undefined)
  }
  const step = (by: number) => {
    if (!hits.length) return
    pick(hits[(at + by + hits.length) % hits.length]!.id)
    input.current?.focus()
  }
  const status = waiting
    ? t('running.finding')
    : failed
      ? t('running.findError')
      : hits.length
        ? t('running.found', { at: at + 1, count: hits.length })
        : t('running.noMatch')
  const label = t('running.find')
  return (
    <div className="field rnFind" role="search" aria-label={label} data-active={active}>
      <Search aria-hidden="true" />
      <input
        ref={input}
        type="search"
        placeholder={label}
        aria-label={label}
        aria-keyshortcuts="Control+f Meta+f"
        title={t('running.findHint')}
        maxLength={200}
        autoComplete="off"
        spellCheck={false}
        value={text}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Escape') {
            e.stopPropagation()
            e.preventDefault()
            if (text) change('')
            else input.current?.blur()
          }
          if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            step(e.key === 'ArrowUp' || e.shiftKey ? -1 : 1)
          }
        }}
      />
      {!text && <kbd>{keyName('F')}</kbd>}
      {active && (
        <span
          className="rnFindCount"
          role="status"
          aria-live="polite"
          aria-label={status}
          data-tip={status}
          data-empty={!waiting && !hits.length}
        >
          {hits.length ? at + 1 + '/' + hits.length : !waiting && !failed ? '0' : ''}
          {waiting ? '…' : failed ? '!' : ''}
        </span>
      )}
      {active && hits.length > 1 && (
        <>
          <button
            className="rnFindPrev"
            aria-label={t('running.findPrev')}
            data-tip={t('running.findPrev')}
            onClick={() => step(-1)}
          >
            <ChevronUp />
          </button>
          <button
            className="rnFindNext"
            aria-label={t('running.findNext')}
            data-tip={t('running.findNext')}
            onClick={() => step(1)}
          >
            <ChevronDown />
          </button>
        </>
      )}
      {!!text && (
        <button
          className="rnFindClear"
          aria-label={t('running.findClear')}
          data-tip={t('running.findClear')}
          onClick={() => {
            change('')
            input.current?.focus()
          }}
        >
          <X />
        </button>
      )}
    </div>
  )
})
