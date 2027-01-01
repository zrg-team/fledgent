import { useVirtualizer } from '@tanstack/react-virtual'
import { Search } from 'lucide-react'
import { useCallback, useDeferredValue, useRef, useState, type ReactNode } from 'react'
import type { Client } from '@fledgent/contracts'
import { ClientPicker } from '../../components/ClientPicker'
import { useI18n } from '../../i18n/I18nProvider'
import { useClients } from '../../lib/useClients'
import type { RunOrigin } from './model'

export function useLibrary(defaultSort = 'new') {
  const defaults = {
    client: '' as Client | '',
    origins: [] as RunOrigin[],
    days: '',
    scope: '',
    sort: defaultSort,
    kind: 'all',
  }
  const [text, search] = useState('')
  const query = useDeferredValue(text.trim())
  const [filter, set] = useState(defaults)
  const offset = useRef(0)
  const change = (value: Partial<typeof defaults>) => {
    offset.current = 0
    set({ ...filter, ...value })
  }
  const { client, origins, days, scope, kind, sort } = filter
  const filtered =
    origins.length > 0 || !!(text || client || days || scope || kind !== 'all' || sort !== defaultSort)
  return { text, search, query, filter, offset, change, filtered, reset: () => change(defaults) }
}

export function LibraryControls({
  library,
  from,
  placeholder,
  dateLabel,
  sortLabel,
  kinds,
  action,
  orders,
  children,
}: {
  library: ReturnType<typeof useLibrary>
  /** Whose sessions are in the list. They stay when the program is gone. */
  from: readonly Client[]
  placeholder: string
  dateLabel: string
  sortLabel: string
  kinds: readonly (readonly [string, string, number, string?])[]
  action?: ReactNode
  /** Orders that this list has besides the two by time. */
  orders?: readonly (readonly [string, string])[]
  children?: ReactNode
}) {
  const { t, fmt } = useI18n()
  const { text, search, filter, offset, change, filtered, reset } = library
  const { client, days, sort, kind } = filter
  return (
    <>
      <div className="ftLibrarySearch">
        <label className="ftSearch">
          <Search />
          <input
            type="search"
            placeholder={placeholder}
            aria-label={placeholder}
            value={text}
            onChange={(e) => {
              offset.current = 0
              search(e.target.value)
            }}
          />
        </label>
        {action}
      </div>
      <div className="ftLibraryFilters">
        <ClientPicker
          label={t('common.client')}
          all={t('common.allClients')}
          list={useClients(from)}
          client={client || undefined}
          choose={(c) => change({ client: c ?? '' })}
        />
        <select aria-label={dateLabel} value={days} onChange={(e) => change({ days: e.target.value })}>
          <option value="">{t('costs.allTime')}</option>
          <option value="1">{t('terminals.today')}</option>
          <option value="7">{t('terminals.thisWeek')}</option>
          <option value="30">{t('tasks.last30Days')}</option>
        </select>
        {children}
        <select aria-label={sortLabel} value={sort} onChange={(e) => change({ sort: e.target.value })}>
          {orders?.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
          <option value="new">{t('tasks.newestFirst')}</option>
          <option value="old">{t('tasks.oldestFirst')}</option>
        </select>
      </div>
      <div className="ftLibraryKinds">
        {kinds.map(([value, label, count, tip]) => (
          <button
            key={value}
            aria-pressed={kind === value}
            aria-label={label}
            title={tip}
            onClick={() => change({ kind: value })}
          >
            {label} <small>{fmt.number(count)}</small>
          </button>
        ))}
        {filtered && (
          <button
            className="ftText"
            onClick={() => {
              search('')
              reset()
            }}
          >
            {t('tasks.clearFilters')}
          </button>
        )}
      </div>
    </>
  )
}

// Measure only the visible cards and a few either side. A row can grow when
// more tasks are linked, the title wraps, or the window is resized.
export function Results<T>({
  items,
  row,
  itemKey,
  estimate = 120,
  initial,
  remember,
  empty,
}: {
  items: T[]
  row: (item: T) => ReactNode
  itemKey: (item: T) => string
  estimate?: number
  initial: number
  remember: (top: number) => void
  empty: string
}) {
  const list = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({
    count: items.length,
    getScrollElement: () => list.current,
    estimateSize: () => estimate,
    getItemKey: useCallback((i: number) => itemKey(items[i]), [items, itemKey]),
    initialOffset: initial,
    overscan: 4,
  })
  return (
    <div ref={list} className="ftLibraryList" onScroll={(e) => remember(e.currentTarget.scrollTop)}>
      {!items.length && <p>{empty}</p>}
      <div style={{ position: 'relative', height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map(({ key, index, start }) => {
          return (
            <div
              key={key}
              data-index={index}
              ref={virtual.measureElement}
              className="ftLibraryRow"
              style={{ transform: 'translateY(' + start + 'px)' }}
            >
              {row(items[index])}
            </div>
          )
        })}
      </div>
    </div>
  )
}
