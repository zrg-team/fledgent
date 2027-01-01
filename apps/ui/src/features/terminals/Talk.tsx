import { clientFacts, type Hit, wordsOf } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { ArrowDown } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Notice } from '../../components/Notice'
import { localizeSample } from '../../demo/localize'
import { useI18n } from '../../i18n/I18nProvider'
import { useRows } from '../../lib/useRows'
import { useVisible } from '../../lib/useVisible'
import { markWords } from '../../lib/marks'
import { demo } from '../../services/api'
import { Elapsed } from '../running/Elapsed'
import { guessOf, itemsOf, keyOfItem, type ResultRow, type Source } from './source'
import type { Find } from './find'
import { groupKey, Item } from './Item'
import { commandKey } from './look'
import { MessageRail } from './MessageRail'
import { messagesOf } from './messages'
import { useCell } from './room'
import { useConversation } from './useConversation'

/** More is read when less than this many pixels are left. */
const soon = 4000

/**
 * What an agent was asked, what it says and what it does. It looks like the terminal of its client
 * and follows the end like one. Only what can be seen is on the page, so a session of many days is
 * as quick as a new one.
 */
export function Talk({
  from: source,
  ended,
  works,
  find,
  jump,
}: {
  from: Source
  ended?: boolean
  /** Since when it works on something. */
  works?: number
  /** Its words are marked, and its row is shown. */
  find?: Find
  jump?: (hit: Hit) => void
}) {
  const { t } = useI18n()
  const { client } = source,
    { opens, box: boxed, style } = clientFacts[client].look
  const box = useRef<HTMLDivElement>(null)
  const [away, setAway] = useState(false),
    [expanded, setExpanded] = useState(false),
    /** Commands and results switched individually, relative to the current expansion mode. */
    [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  const visible = useVisible(box)
  useEffect(() => {
    // Coming from a live terminal, its marker has just left the page.
    if (find?.jumpOnly) box.current?.focus({ preventScroll: true })
  }, [])
  const follows = useRef(true)
  const { part, ready, problem, more, reach, end } = useConversation(source, {
    ended,
    visible,
    atEnd: () => follows.current,
  })

  const shown = useMemo(() => (demo ? localizeSample(part.rows, t) : part.rows), [part.rows, t])
  const { items, keys, results } = useMemo(() => {
    const items = itemsOf(client, shown)
    const results = new Map<string, ResultRow>()
    for (const r of shown) if (r.kind === 'result') results.set(r.id, r)
    return { items, results, keys: items.map(keyOfItem) }
  }, [client, shown])
  const messages = useMemo(() => (jump ? messagesOf(shown) : []), [shown, !!jump])
  const [position, setPosition] = useState<Hit | number>()
  const hit = find?.hit
  const cell = useCell()
  const [letters, setLetters] = useState(100)
  useLayoutEffect(() => {
    const widths = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      if (width) setLetters(Math.max(20, Math.floor(width / cell.width) - 2))
    })
    widths.observe(box.current!)
    return () => widths.disconnect()
  }, [cell.width])
  const list = useRows(keys, (i) => guessOf(client, items[i]!, results, letters, cell.height), {
    end: true,
    changed(list) {
      follows.current = list.follows
      setAway(!list.follows || !part.live)
      if (!ready || !visible) return
      if (jump && items.length) {
        const placeAt = (i: number) => {
          const item = items[i]!
          return item.kind === 'steps' ? item.steps[0]!.place : item.place
        }
        const first = placeAt(list.first())
        const last = placeAt(list.first(list.box!.clientHeight - 1))
        // Keep the selected mark bright while its message is in view.
        const selected = hit && hit.place >= first && hit.place <= last
        setPosition(selected ? hit : list.follows && part.live ? undefined : first)
      }
      const left = list.left()
      if (left.start < soon && part.start) void more('before')
      else if (left.end < soon && !part.live) void more('after')
    },
  })
  // The last row is only the end when nothing comes after it.
  list.whole = part.live
  const setBox = useCallback((el: HTMLDivElement | null) => {
    box.current = el
    list.setBox(el)
  }, [])

  const toggle = useCallback(
    (key: string) =>
      setOpened((old) => {
        const next = new Set(old)
        if (!next.delete(key)) next.add(key)
        return next
      }),
    [],
  )
  /** The row of a search. It is shown as soon as it is here. */
  const wanted = useRef<typeof hit>(undefined)
  useEffect(() => {
    wanted.current = hit
    void reach(hit)
    if (!hit) return
    // A step can be inside a line that sums up several, and the words far down in its result.
    if (hit.kind === 'step' || hit.kind === 'result')
      setOpened((old) => {
        const next = new Set(old)
        const key = hit.kind === 'step' ? commandKey(hit.id) : hit.id
        if (expanded) next.delete(key)
        else next.add(groupKey(hit.id)).add(key)
        return next
      })
  }, [hit])
  useEffect(() => {
    const { current: hit } = wanted
    if (!hit) return
    const x = items.find((x) =>
      x.kind === 'steps' ? x.steps.some((s) => s.id === hit.id) : x.id === hit.id && x.kind === hit.kind,
    )
    if (!x) return
    wanted.current = undefined
    list.show(keyOfItem(x), 'middle')
  }, [hit, items])
  const words = useMemo(() => wordsOf(find?.text ?? ''), [find?.text])
  useLayoutEffect(() => {
    if (!words.length) return
    markWords(box.current, words)
    return () => markWords(null, [])
  })

  const last = items.length - 1
  return (
    <div className="tmTalkBox">
      <div
        className="tmTalk"
        style={{ ...cell.style, ...style }}
        data-client={client}
        data-box={boxed}
        ref={setBox}
        tabIndex={0}
        role="log"
        aria-keyshortcuts={opens && 'Control+O'}
        onKeyDown={(e) => {
          if (!opens || e.code !== 'KeyO' || !e.ctrlKey || e.altKey || e.shiftKey) return
          e.preventDefault()
          if (e.repeat) return
          setExpanded(!expanded)
          setOpened(new Set())
        }}
        aria-label={t('terminals.talk')}
      >
        {problem ? (
          <Notice kind="warn">{translateText(problem, t)}</Notice>
        ) : !items.length ? (
          <p className="tmQuiet">{t(ready ? 'terminals.nothingYet' : 'terminals.reading')}</p>
        ) : (
          part.start > 0 && <p className="tmQuiet">{t('terminals.reading')}</p>
        )}
        <div className="tkList" ref={list.setList}>
          <div />
          {items.slice(list.from, list.to).map((x, i) => (
            <Item
              key={keyOfItem(x)}
              item={x}
              client={client}
              results={results}
              runs={!ended && part.live && list.from + i === last}
              columns={letters}
              expanded={expanded}
              opened={opened}
              toggle={toggle}
              hit={hit?.id}
            />
          ))}
          <div />
        </div>
        {!!works && ready && part.live && (
          <p className="tkWorks">
            <i aria-hidden="true">✻</i> {t('terminals.mood_working')}… (<Elapsed since={works} />)
          </p>
        )}
      </div>
      {jump && (
        <MessageRail
          from={source}
          messages={messages}
          partial={!!part.start || !part.live}
          position={position}
          jump={jump}
        />
      )}
      {away && (
        <button
          className="tmLatest"
          onClick={() => {
            end()
            list.end()
          }}
        >
          <ArrowDown />
          {t('terminals.latest')}
        </button>
      )}
    </div>
  )
}
