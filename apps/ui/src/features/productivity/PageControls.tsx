import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'

const size = 30

// Keep the number of mounted rows bounded even at the end of a large result.
export function usePage<T>(rows: T[]) {
  const [position, move] = useState({ rows, start: 0 })
  if (position.rows !== rows) move({ rows, start: 0 })
  const start = position.rows === rows ? position.start : 0
  return {
    items: rows.slice(start, start + size),
    start,
    total: rows.length,
    go: (start: number) => move({ rows, start }),
  }
}

export function PageControls({ page }: { page: ReturnType<typeof usePage> }) {
  const { t, fmt } = useI18n()
  const { start, total, go } = page
  if (total <= size) return null
  return (
    <div className="prodPages">
      <button
        className="iconBtn small"
        aria-label={t('storage.previous')}
        data-tip={t('storage.previous')}
        disabled={start === 0}
        onClick={() => go(start - size)}
      >
        <ChevronLeft />
      </button>
      <span>
        {fmt.number(start + 1)}–{fmt.number(Math.min(start + size, total))} / {fmt.number(total)}
      </span>
      <button
        className="iconBtn small"
        aria-label={t('storage.next')}
        data-tip={t('storage.next')}
        disabled={start + size >= total}
        onClick={() => go(start + size)}
      >
        <ChevronRight />
      </button>
    </div>
  )
}
