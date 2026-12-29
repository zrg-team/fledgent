import { ArrowLeft, ChevronDown, ChevronUp } from 'lucide-react'
import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { escapeKey } from '../../lib/keys'
import { useCloseKey } from '../../lib/useCloseKey'

/** Where a memory is in the list, and the way to the one before and after it. */
export type Steps = { at: number; total: number; go: (by: 1 | -1) => void }

/** What is open, in the place of the list. The line above it leads back there, and on to the next one. */
export function MemoryOpen({
  of,
  back,
  steps,
  children,
}: {
  /** What it is about. Another one starts at the top again. */
  of: string
  back: { name: string; go: () => void }
  /** Only for what is in the list. */
  steps?: Steps
  children: ReactNode
}) {
  const { t, fmt } = useI18n()
  const box = useRef<HTMLElement>(null)
  useCloseKey(back.go)
  // The list is out of sight now. Whoever has come from there goes on here with the keyboard.
  useLayoutEffect(() => {
    const el = box.current!
    if (el.parentElement!.contains(document.activeElement))
      el.querySelector('button')!.focus({ preventScroll: true })
  }, [])
  function key(e: KeyboardEvent) {
    const by = ({ ArrowDown: 1, ArrowUp: -1 } as const)[e.key]
    if (!by || !steps) return
    e.preventDefault()
    steps.go(by)
  }
  const step = (by: 1 | -1, name: string, icon: ReactNode, last: boolean) => (
    <button
      className="iconBtn small"
      aria-label={name}
      data-tip={name + ' · ' + (by > 0 ? '↓' : '↑')}
      disabled={last}
      onClick={() => steps!.go(by)}
    >
      {icon}
    </button>
  )
  return (
    <section className="memOpen" ref={box}>
      <header onKeyDown={key}>
        <button className="btn ghost small" data-tip={escapeKey} onClick={back.go}>
          <ArrowLeft />
          <span>{back.name}</span>
        </button>
        {steps && (
          <span className="push">
            <small>
              {t('memory.position', { at: fmt.number(steps.at), total: fmt.number(steps.total) })}
            </small>
            {step(-1, t('memory.previous'), <ChevronUp />, steps.at === 1)}
            {step(1, t('memory.next'), <ChevronDown />, steps.at === steps.total)}
          </span>
        )}
      </header>
      <div className="inspector memInspector" key={of}>
        {children}
      </div>
    </section>
  )
}
