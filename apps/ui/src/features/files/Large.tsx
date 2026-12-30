import type { FileLines, ProjectFile } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { useEffect, useRef, useState } from 'react'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { untilSeen } from '../../lib/sight'
import { files } from '../../services/api'
import { useRows } from './useRows'

const batch = 128
const height = 22

/** At most one read in flight. Scrolling replaces the desired range instead of queuing
 * requests for every intermediate position. Indexing yields to the visible rows. */
export function Large({ id, file, line }: { id: string; file: ProjectFile; line?: number }) {
  const { t } = useI18n()
  const [state, set] = useState<{ count: number; done: boolean; target?: number; problem?: Text }>({
    count: 0,
    done: false,
  })
  const { ref, rows, pixels, scroll, onScroll } = useRows(state.count, height)
  const first = Math.floor((rows[0]?.index ?? 0) / batch) * batch
  const last = Math.floor((rows.at(-1)?.index ?? 0) / batch) * batch
  const pages = useRef(new Map<number, FileLines['lines']>())
  const wanted = useRef({ first, last })
  const wake = useRef<() => void>(() => {})
  const jumped = useRef(false)
  useEffect(() => {
    wanted.current = { first, last }
    wake.current()
  }, [first, last])
  useEffect(() => {
    if (!jumped.current && state.target !== undefined && rows.length && state.done) {
      jumped.current = true
      scroll(state.target, true)
    }
  })
  useEffect(() => {
    let stopped = false,
      busy = false,
      count = 0,
      done = false
    let target: number | undefined
    let seeking = line
    const cache = pages.current
    async function pump() {
      if (busy || stopped) return
      busy = true
      try {
        while (!stopped) {
          await untilSeen()
          if (stopped) return
          const { first, last } = wanted.current
          let from: number | undefined
          for (let i = first; i <= last; i += batch) {
            if ((!count || i < count) && !cache.has(i)) {
              from = i
              break
            }
          }
          if (from === undefined && done && !seeking) {
            // Keep the next page ready for normal scrolling, including a reversal.
            from = [last + batch, first - batch].find((i) => i >= 0 && i < count && !cache.has(i))
            if (from === undefined) return
          }
          const part = await files.lines(
            id,
            file.path,
            file.stamp,
            from,
            from === undefined ? seeking : undefined,
          )
          if (stopped) return
          count = part.rows
          done = part.done
          if (part.row !== undefined) target = part.row
          if (from === undefined && (done || target !== undefined)) seeking = undefined
          if (from !== undefined && part.lines.length) {
            cache.set(from, part.lines)
            for (const key of cache.keys())
              if (key < first - 3 * batch || key > last + 3 * batch) cache.delete(key)
          }
          set({ count, done, target })
        }
      } catch (e) {
        stopped = true
        set({ count, done, problem: toText(e) })
      } finally {
        busy = false
      }
    }
    wake.current = () => void pump()
    void pump()
    return () => {
      stopped = true
    }
  }, [id, file.path, file.stamp, line])
  return (
    <>
      {state.problem && <Notice kind="warn">{translateText(state.problem, t)}</Notice>}
      <div
        className="fileLarge"
        ref={ref}
        role="region"
        tabIndex={0}
        aria-label={file.path}
        onScroll={onScroll}
      >
        <div style={{ height: pixels }}>
          {rows.map(({ index, top }) => {
            const [number, text] = pages.current.get(index - (index % batch))?.[index % batch] ?? []
            return (
              <div
                key={index}
                style={{ top, height }}
                data-mark={number !== undefined && number === line}
              >
                <span aria-hidden>{number === 0 ? '↳' : number}</span>
                {text ?? '…'}
              </div>
            )
          })}
        </div>
      </div>
      <footer className="fileStatus">
        <span>{t('preview.paged')}</span>
        {!state.done && !state.problem && <span role="status">{t('preview.indexing')}</span>}
      </footer>
    </>
  )
}
