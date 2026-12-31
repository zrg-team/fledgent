import type { TeamMember } from '@fledgent/contracts'
import { AtSign, CornerDownLeft } from 'lucide-react'
import {
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import type { QuestionProps } from './Composer'
import { MemberIcon } from './MemberIcon'
import { mentionRanges } from './questionModel'

/** Only complete names become recipients. Keep the caret in the editor while navigating suggestions. */
export function useMentions(
  props: QuestionProps,
  field: RefObject<HTMLTextAreaElement | null>,
  text: string,
  write: (next: string) => void,
) {
  const { t } = useI18n()
  const { book, ctx } = props
  const id = useId()
  const [caret, move] = useState(-1)
  const [index, choose] = useState(0)
  const position = useRef<number | null>(null)
  const before = caret < 0 ? '' : text.slice(0, caret)
  const start = before.lastIndexOf('@')
  const query = before.slice(start + 1).toLowerCase()
  const eligible =
    start >= 0 &&
    (start === 0 || !/[\p{L}\p{M}\p{N}_.@-]/u.test(before[start - 1])) &&
    !/[\n@]/.test(query) &&
    !query.startsWith(' ')
  const matches = eligible ? book.members.filter((m) => m.name.toLowerCase().startsWith(query)) : []
  const exact = matches.some((m) => m.name.toLowerCase() === query)
  const open = matches.length > 0 && (!exact || matches.length > 1)
  const selected = Math.min(index, matches.length - 1)
  const current = matches[selected]
  const rows = useRef<HTMLButtonElement[]>([])
  useLayoutEffect(() => {
    if (open) rows.current[selected]?.scrollIntoView({ block: 'nearest' })
  }, [selected, open])
  useLayoutEffect(() => {
    const at = position.current
    if (at === null) return
    position.current = null
    field.current?.focus({ preventScroll: true })
    field.current?.setSelectionRange(at, at)
  }, [field, text])
  useLayoutEffect(() => {
    move(-1)
    choose(0)
  }, [props.question])
  function insert(next: string, at: number, suggest = false) {
    if (next.length > (field.current?.maxLength ?? 4000)) return
    position.current = at
    write(next)
    choose(0)
    move(suggest ? at : -1)
    if (text === next) {
      position.current = null
      field.current?.focus({ preventScroll: true })
      field.current?.setSelectionRange(at, at)
    }
  }
  useImperativeHandle(props.mention, () => (m: TeamMember) => {
    // Reply always addresses just this member. Preserve the rest of a draft.
    let body = text
    for (const { start, end } of mentionRanges(text, book.members).reverse())
      body = body.slice(0, start) + body.slice(start === 0 ? end : start + 1)
    const next = '@' + m.name + ' ' + body.trimStart()
    insert(next, next.length)
  })
  function complete(m: TeamMember) {
    const rest = text.slice(caret)
    const known = mentionRanges(text, book.members).find((x) => x.start === start)
    const end = known?.end ?? caret + (rest.match(/^[\p{L}\p{M}\p{N}_-]*/u)?.[0].length ?? 0)
    const head = text.slice(0, start) + '@' + m.name + ' '
    insert(head + text.slice(end).replace(/^ /, ''), head.length)
  }
  function trigger() {
    const at = field.current?.selectionStart ?? text.length
    const head = text.slice(0, at)
    if (open) {
      field.current?.focus()
      move(-1)
      return
    }
    const prefix = head + (/\S$/u.test(head) ? ' @' : '@')
    insert(prefix + text.slice(field.current?.selectionEnd ?? at), prefix.length, true)
  }
  function keydown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!open || e.shiftKey) return false
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp')
      choose((selected + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length)
    else if (e.key === 'Escape') move(-1)
    else if (e.key === 'Enter' || e.key === 'Tab') {
      if (!e.repeat) complete(current)
    } else return false
    e.preventDefault()
    e.stopPropagation()
    return true
  }
  return {
    keydown,
    changed(el: HTMLTextAreaElement) {
      choose(0)
      move(el.selectionStart === el.selectionEnd ? el.selectionStart : -1)
    },
    input: {
      'aria-autocomplete': 'list' as const,
      'aria-controls': open ? id : undefined,
      'aria-activedescendant': open ? id + '-' + selected : undefined,
      onBlur: () => move(-1),
      onClick: () => move(field.current?.selectionStart ?? -1),
    },
    trigger: (
      <button
        type="button"
        className="iconBtn mentionTrigger"
        aria-label={t('questions.mention')}
        data-tip={t('questions.mention')}
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={trigger}
      >
        <AtSign />
      </button>
    ),
    menu: open && (
      <div className="mentionPicker" onMouseDown={(e) => e.preventDefault()}>
        <b>{t('questions.mention')}</b>
        <div role="listbox" id={id} aria-label={t('questions.mention')}>
          {matches.map((m, i) => (
            <button
              type="button"
              role="option"
              id={id + '-' + i}
              key={m.id}
              ref={(el) => {
                if (el) rows.current[i] = el
              }}
              tabIndex={-1}
              aria-selected={i === selected}
              onClick={() => complete(m)}
            >
              <MemberIcon member={m} project={ctx.a} size={34} bust />
              <span className="cut">{m.name}</span>
              <small className="cut">{m.title}</small>
              {i === selected && <CornerDownLeft />}
            </button>
          ))}
        </div>
      </div>
    ),
  }
}
