import type { Hit } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { ArrowDown, ArrowUp, LoaderCircle, Wrench, X } from 'lucide-react'
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Choices } from '../../components/Choices'
import { Notice } from '../../components/Notice'
import { SearchBox } from '../../components/shelf/SearchBox'
import { useI18n } from '../../i18n/I18nProvider'
import { escapeKey } from '../../lib/keys'
import { useRows } from '../../lib/useRows'
import type { FindIn } from './find'
import { Snippet } from './Snippet'
import type { Source } from './source'
import { type Speaker, useHits } from './useHits'

const nameOf = (h: Hit) => `${h.place}:${h.kind}:${h.id}`
const kinds = {
  ask: 'terminals.said_ask',
  say: 'terminals.said_say',
  step: 'terminals.said_step',
  result: 'terminals.said_result',
  message: 'messages.session',
} as const

/** Finds words in a conversation. The newest place is on top, and Enter goes from one to the next. */
export function FindPanel({ from, find, bare }: { from: Source; find: FindIn; bare?: boolean }) {
  const { t, fmt } = useI18n()
  const { text, hit } = find.find!
  const [tools, setTools] = useState(hit?.kind === 'step' || hit?.kind === 'result')
  const [speaker, choose] = useState<Speaker>('messages')
  const canSearchTools = !bare && speaker === 'messages'
  const { hasQuery, found, asking, problem } = useHits(from, text, speaker, canSearchTools && tools)
  const hits = found?.hits ?? []
  const names = useMemo(() => hits.map(nameOf), [found])
  const list = useRows(names, () => 62)
  const at = hit ? names.indexOf(nameOf(hit)) : -1
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [])
  useEffect(() => {
    if (at >= 0) list.show(names[at]!, 'near')
  }, [at, names])
  /** The next one is older. After the last one comes the first. */
  function go(step: 1 | -1) {
    const next = hits[(at < 0 && step < 0 ? hits.length - 1 : at + step + hits.length) % hits.length]
    if (next) find.change({ hit: { ...next } })
  }
  function key(e: KeyboardEvent) {
    const step = e.key === 'Enter' ? (e.shiftKey ? -1 : 1) : { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (e.key === 'Escape') {
      e.stopPropagation()
      find.close()
    } else if (step && (e.target === field.current || e.key !== 'Enter')) {
      e.preventDefault()
      go(step as 1 | -1)
    }
  }
  const count = found?.count ?? 0
  return (
    <div className="tmFindIn" role="search" aria-label={t('terminals.find')} onKeyDownCapture={key}>
      <header>
        <SearchBox
          ref={field}
          label={t('terminals.find')}
          placeholder={t('terminals.find')}
          value={text}
          change={(text) => find.change({ text, hit: undefined })}
          clear={() => {
            find.change({ text: '', hit: undefined })
            field.current?.focus()
          }}
        />
        <button
          className="iconBtn small"
          aria-label={t('common.close')}
          data-tip={t('common.close') + ' · ' + escapeKey}
          onClick={find.close}
        >
          <X />
        </button>
      </header>
      {hasQuery && (
        <Choices<Speaker>
          name="wide"
          label={t('terminals.speaker')}
          chosen={speaker}
          choose={(next) => {
            if (speaker !== next) {
              choose(next)
              find.change({ hit: undefined })
            }
            field.current?.focus()
          }}
          items={[
            { id: 'messages', name: t('terminals.everyone') },
            { id: 'ask', name: t('terminals.yours') },
            { id: 'say', name: t('terminals.answers') },
          ]}
        />
      )}
      <div className="tmFindBar">
        <span role="status">
          {asking ? (
            <LoaderCircle className="turning" size={14} />
          ) : !found ? (
            t('terminals.findHint')
          ) : at >= 0 ? (
            t('terminals.placeOf', { n: at + 1, count: fmt.number(count) })
          ) : (
            t('terminals.places', { count })
          )}
        </span>
        {hasQuery && canSearchTools && (
          <button
            className="iconBtn small"
            aria-pressed={tools}
            aria-label={t('terminals.withTools')}
            data-tip={t('terminals.withTools')}
            onClick={() => {
              setTools(!tools)
              find.change({ hit: undefined })
              field.current?.focus()
            }}
          >
            <Wrench />
          </button>
        )}
        <button
          className="iconBtn small"
          disabled={!hits.length}
          aria-label={t('terminals.newerPlace')}
          data-tip={t('terminals.newerPlace') + ' (Shift+Enter)'}
          onClick={() => go(-1)}
        >
          <ArrowUp />
        </button>
        <button
          className="iconBtn small"
          disabled={!hits.length}
          aria-label={t('terminals.olderPlace')}
          data-tip={t('terminals.olderPlace') + ' (Enter)'}
          onClick={() => go(1)}
        >
          <ArrowDown />
        </button>
      </div>
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      <div className="tmHits" ref={list.setBox}>
        <div ref={list.setList}>
          <div />
          {hits.slice(list.from, list.to).map((h, i) => (
            <button
              className="tmPlace"
              key={names[list.from + i]}
              aria-current={list.from + i === at || undefined}
              onClick={() => find.change({ hit: { ...h } })}
            >
              <small>
                {t(kinds[h.kind])}
                <time>{fmt.moment(h.at)}</time>
              </small>
              <Snippet hit={h} />
            </button>
          ))}
          <div />
        </div>
        {!!found && !count && !tools && canSearchTools && (
          <button
            className="btn small"
            onClick={() => {
              setTools(true)
              field.current?.focus()
            }}
          >
            <Wrench />
            {t('terminals.withTools')}
          </button>
        )}
        {!!found && count > hits.length && (
          <p className="tmQuiet">{t('terminals.newestPlaces', { count: hits.length })}</p>
        )}
      </div>
    </div>
  )
}
