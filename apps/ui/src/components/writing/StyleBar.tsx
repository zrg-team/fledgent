import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Strikethrough,
  TextQuote,
} from 'lucide-react'
import type { EditorState } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { Fragment, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../../i18n/I18nProvider'
import { above } from '../../lib/above'
import { keyName, mac } from '../../lib/keys'
import { hasLines, stylesOf, toggle, type Style } from './styles'

const shift = (key: string) => keyName((mac ? '⇧ ' : 'Shift ') + key),
  alt = (key: string) => keyName((mac ? '⌥ ' : 'Alt ') + key)
const groups = [
  [
    ['strong', 'tasks.styleBold', Bold, keyName('B')],
    ['em', 'tasks.styleItalic', Italic, keyName('I')],
    ['strike', 'tasks.styleStrike', Strikethrough, shift('S')],
    ['code', 'tasks.styleCode', Code, keyName('E')],
  ],
  [
    ['h1', 'tasks.styleHeading1', Heading1, alt('1')],
    ['h2', 'tasks.styleHeading2', Heading2, alt('2')],
    ['h3', 'tasks.styleHeading3', Heading3, alt('3')],
  ],
  [
    ['bullets', 'tasks.styleBullets', List, shift('8')],
    ['numbers', 'tasks.styleNumbers', ListOrdered, shift('7')],
    ['boxes', 'tasks.styleBoxes', ListTodo, shift('9')],
    ['quote', 'tasks.styleQuote', TextQuote, shift('.')],
  ],
] as const satisfies readonly (readonly (readonly [Style, string, typeof Bold, string])[])[]

/** The nearest part of the page that scrolls, so that the bar leaves together with the text. */
function roomOf(el: HTMLElement) {
  for (let x = el.parentElement; x; x = x.parentElement)
    if (/auto|scroll/.test(getComputedStyle(x).overflowY)) return x.getBoundingClientRect()
  return new DOMRect(0, 0, innerWidth, innerHeight)
}

/** Styles for the selected text. The selection stays while they are used. */
export function StyleBar({
  view,
  state,
  line,
  link,
  close,
  away,
}: {
  view: EditorView
  state: EditorState
  /** A single line cannot become a heading or a list. */
  line: boolean
  link: () => void
  close: () => void
  /** Somebody went on somewhere else on the page. */
  away: () => void
}) {
  const { t } = useI18n()
  const bar = useRef<HTMLDivElement>(null)
  const { from, to } = state.selection
  const on = stylesOf(state)
  const linked = state.doc.rangeHasMark(from, to, state.schema.marks.link)
  useLayoutEffect(() => {
    const el = bar.current!
    const place = () => {
      if (view.isDestroyed || to > view.state.doc.content.size) return
      const start = view.coordsAtPos(from, 1),
        end = view.coordsAtPos(to, -1),
        room = roomOf(view.dom)
      const { offsetWidth: width, offsetHeight: height } = el
      const same = Math.abs(start.top - end.top) < 4
      const edge = view.dom.getBoundingClientRect().left - 8
      const left = same ? Math.max(edge, (start.left + end.right - width) / 2) : start.left - 8
      // Above the text, where it hides nothing that comes next. Below it when there is no room.
      const top = start.top - height - 8 >= 8 ? start.top - height - 8 : end.bottom + 8
      el.style.left = Math.max(8, Math.min(left, innerWidth - width - 8)) + 'px'
      el.style.top = Math.max(8, Math.min(top, innerHeight - height - 8)) + 'px'
      el.style.visibility = end.bottom < room.top || start.top > room.bottom ? 'hidden' : ''
    }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(el)
    watch.observe(view.dom)
    window.addEventListener('resize', place)
    document.addEventListener('scroll', place, true)
    return () => {
      watch.disconnect()
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', place, true)
    }
  }, [view, state, from, to])

  function step(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      view.focus()
      return close()
    }
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!by) return
    e.preventDefault()
    const all = [...e.currentTarget.querySelectorAll('button')]
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    all[(at + by + all.length) % all.length].focus()
  }
  const button = (
    key: string,
    label: string,
    Icon: typeof Bold,
    keys: string,
    active: boolean,
    act: () => void,
  ) => (
    <button
      key={key}
      type="button"
      className="iconBtn small"
      aria-label={label}
      aria-pressed={active}
      data-tip={label + ' · ' + keys}
      onClick={act}
    >
      <Icon />
    </button>
  )
  return createPortal(
    <div
      ref={bar}
      className="ftStyles"
      role="toolbar"
      aria-label={t('tasks.textStyles')}
      // The text would lose its selection.
      onMouseDown={(e) => e.preventDefault()}
      onKeyDown={step}
      onBlur={({ currentTarget, relatedTarget, target }) => {
        if (currentTarget.contains(relatedTarget) || document.activeElement === target) return
        if (!relatedTarget || view.dom.contains(relatedTarget)) return
        close()
        away()
      }}
    >
      {groups.map((group, i) =>
        i && (line || !hasLines(state)) ? null : (
          <Fragment key={i}>
            {i > 0 && <hr />}
            {group.map(([style, label, Icon, keys]) =>
              button(style, t(label), Icon, keys, on.has(style), () => {
                toggle(style)(view.state, view.dispatch, view)
              }),
            )}
            {!i && button('link', t('tasks.styleLink'), Link2, keyName('K'), linked, link)}
          </Fragment>
        ),
      )}
    </div>,
    above(),
  )
}
