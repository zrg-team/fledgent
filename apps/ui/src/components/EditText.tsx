import { PenLine } from 'lucide-react'
import {
  type CSSProperties,
  type KeyboardEvent as Pressed,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { flushSync } from 'react-dom'
import { useI18n } from '../i18n/I18nProvider'
import { afterClick } from '../lib/afterClick'
import { Writing } from './writing/Writing'

/** How the text was left: with Enter, by going somewhere else, or with Escape. */
export type Left = 'enter' | 'away' | 'escape'

/**
 * Text that is changed where it stands. It never gets a box around it: while somebody writes there is only
 * the caret. Leaving it saves, and Escape brings back what was there. Somebody who points at it sees a
 * pencil, which says how it works.
 */
export function EditText({
  value,
  label,
  save,
  name = '',
  placeholder = '',
  max,
  lines = false,
  styled = false,
  most,
  needed = false,
  problem,
  left,
  focus,
  disabled = false,
}: {
  value: string
  /** What it is, for people who do not see where it stands. */
  label: string
  /** Says whether it worked. What could not be saved stays in the field. */
  save: (text: string, how: Left) => Promise<boolean>
  /** A class for its size and weight. As `short` it is only as wide as its text. */
  name?: string
  placeholder?: string
  max?: number
  /** Enter begins a new line. Without it, Enter is the end. */
  lines?: boolean
  /** It is Markdown, and is written like the description of a task. */
  styled?: boolean
  /** A longer text shows only so many lines until somebody opens it. */
  most?: number
  /** It cannot be empty: then the old text comes back. */
  needed?: boolean
  /** Why a text cannot be saved. */
  problem?: (text: string) => string | undefined
  /** It was left, and what was new in it is saved. */
  left?: (how: Left, text: string) => void
  focus?: boolean
  disabled?: boolean
}) {
  const { t, fmt } = useI18n()
  const [draft, show] = useState<string>()
  const [whole, open] = useState(false),
    [long, measure] = useState(false),
    [failed, fail] = useState(false)
  const box = useRef<HTMLSpanElement>(null),
    how = useRef<Left>('away'),
    // A field can be left before the last letter is drawn.
    written = useRef<string>(undefined),
    // What was handed over already. A field that goes away does not save it once more.
    sent = useRef<string>(undefined)
  const id = useId()
  const text = draft ?? value
  const wrongWith = (next: string) => {
    const over = max ? next.length - max : 0
    return over > 0 ? t('common.tooLong', { count: fmt.number(over) }) : next && problem?.(next)
  }
  const wrong = draft === undefined ? undefined : wrongWith(draft.trim())
  const folded = !!most && !whole
  const field = () => box.current!.querySelector<HTMLElement>('textarea, .ProseMirror')!
  function write(next?: string) {
    written.current = next
    show(next)
  }
  useLayoutEffect(() => {
    if (!most) return
    // It is called before the first picture too, when the sizes of everything are known. Asking for them
    // earlier would lay out the page once for each text.
    const sizes = new ResizeObserver(() => {
      const el = field()
      const { lineHeight, paddingTop } = getComputedStyle(el)
      const over = el.scrollHeight > most * parseFloat(lineHeight) + 2 * parseFloat(paddingTop) + 2
      flushSync(() => measure(over))
    })
    sizes.observe(box.current!)
    return () => sizes.disconnect()
  }, [most, value])

  async function leave() {
    const by = how.current,
      was = written.current,
      next = was?.trim()
    how.current = 'away'
    // Nothing moves away from below the pointer while a click is going on.
    const rest = () => afterClick(() => written.current === was && write())
    fail(false)
    if (by === 'escape' || next === undefined || next === value || (needed && !next)) rest()
    else {
      if (wrongWith(next)) return
      sent.current = was
      if (!(await save(next, by))) {
        sent.current = undefined
        return fail(true)
      }
      rest()
    }
    afterClick(() => left?.(by, by === 'escape' ? value : (next ?? value)))
  }
  // A shortcut can lead to another page before the field was left.
  const unsaved = useRef<() => void>(undefined)
  unsaved.current = () =>
    void (written.current !== undefined && written.current !== sent.current && leave())
  useEffect(() => () => unsaved.current?.(), [])

  /** Enter and Escape end the writing, except where Enter begins a new line. */
  function ends(e: KeyboardEvent | Pressed) {
    const enter = e.key === 'Enter' && (!lines || e.ctrlKey || e.metaKey)
    if (e.key !== 'Escape' && !enter) return false
    e.preventDefault()
    if (enter && wrongWith(written.current?.trim() ?? '')) return true
    how.current = enter ? 'enter' : 'escape'
    field().blur()
    return true
  }
  function change(next: string) {
    sent.current = undefined
    write(next)
  }
  const detail = !styled ? 'common.editLine' : lines ? 'common.editText' : 'common.editStyledLine'
  return (
    <span className={'editText ' + name}>
      <span
        className="editTextBox"
        ref={box}
        data-folded={folded || undefined}
        data-long={(folded && long) || undefined}
        data-wrong={!!wrong || failed || undefined}
        style={most ? ({ '--most': most } as CSSProperties) : undefined}
      >
        {styled ? (
          <Writing
            {...{ value: text, label, placeholder, change, disabled, focus }}
            line={!lines}
            entered={() => open(true)}
            left={() => void leave()}
            keys={ends}
          />
        ) : (
          <>
            {/* A space at the end of a full line takes no room in the field. Here it would begin a new line. */}
            <span className="editTextCopy" data-text={(text || placeholder).replace(/ +$/, '')} />
            <textarea
              rows={1}
              value={text}
              aria-label={label}
              aria-invalid={!!wrong}
              aria-describedby={wrong ? id : undefined}
              placeholder={placeholder}
              maxLength={max}
              autoFocus={focus}
              disabled={disabled}
              onFocus={() => open(true)}
              onChange={(e) => change(lines ? e.target.value : e.target.value.replace(/[\r\n]+/g, ' '))}
              onBlur={(e) => {
                // Somebody who only looks something up in another window goes on writing after that.
                if (document.activeElement !== e.currentTarget) void leave()
              }}
              onKeyDown={(e) => {
                // Enter and Escape also belong to the keyboard that somebody writes Vietnamese with.
                // The next Escape closes what the text stands in.
                if (!e.nativeEvent.isComposing && ends(e)) e.stopPropagation()
              }}
            />
          </>
        )}
        {!disabled && (
          <button
            type="button"
            className="editPen"
            // The text itself is the next stop of the keyboard.
            tabIndex={-1}
            aria-label={t('common.editOf', { name: label })}
            data-tip={t('common.editHow')}
            data-tip-detail={t(detail)}
            onClick={() => field().focus()}
          >
            <PenLine />
          </button>
        )}
      </span>
      {long && (
        <button
          type="button"
          className="link"
          aria-expanded={whole}
          onClick={() => {
            open(!whole)
            // The end of a long text can be far below its beginning.
            if (whole) requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'nearest' }))
          }}
        >
          {t(whole ? 'terminals.less' : 'common.showMore')}
        </button>
      )}
      {wrong && (
        <small id={id} role="alert">
          {wrong}
        </small>
      )}
    </span>
  )
}
