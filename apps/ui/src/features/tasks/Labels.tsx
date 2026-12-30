import { useRef, useState } from 'react'
import { Check, ChevronsDown, CircleAlert, Plus, Tag, X } from 'lucide-react'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { boardFile, priorities, tagColors, uniqueLabels, type Priority, type Task } from './model'
import type { Change } from './Editor'
import type { Work } from './work'

type PropertyProps = { w: Work; t: Task; change: Change }

const priorityKeys = {
  Lowest: 'tasks.lowest',
  Low: 'tasks.low',
  Medium: 'tasks.medium',
  High: 'tasks.high',
  Urgent: 'tasks.urgent',
} as const
export function PriorityIcon({ value }: { value: Priority }) {
  const { t } = useI18n()
  return (
    <span
      className="ftBars"
      data-level={value}
      title={t('tasks.priority') + ' · ' + t(priorityKeys[value])}
    >
      {value === 'Urgent' ? (
        <CircleAlert />
      ) : value === 'Lowest' ? (
        <ChevronsDown />
      ) : (
        <>
          <i />
          <i />
          <i />
        </>
      )}
    </span>
  )
}
export function PriorityPicker({
  value,
  onChange,
}: {
  value: Priority
  onChange: (next: Priority) => void
}) {
  const { t } = useI18n()
  const at = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false)
  return (
    <>
      <button
        className="ftProperty"
        type="button"
        ref={at}
        aria-label={t('tasks.priority')}
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        <PriorityIcon value={value} />
        {t(priorityKeys[value])}
      </button>
      {open && (
        <Popover
          at={at}
          label={t('tasks.priority')}
          role="menu"
          name="ftOptions ftPriority"
          close={() => show(false)}
        >
          {priorities.map((level) => (
            <button
              key={level}
              role="menuitemradio"
              aria-checked={value === level}
              onClick={() => {
                onChange(level)
                show(false)
              }}
            >
              <PriorityIcon value={level} />
              <span>{t(priorityKeys[level])}</span>
              {level === value && <Check />}
            </button>
          ))}
        </Popover>
      )}
    </>
  )
}

export function colorOf(w: Work, label: string) {
  const key = label.toLowerCase()
  const chosen = w.tasks.colors.get(key)
  if (chosen) return chosen
  let hash = 0
  for (const c of key) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
  return tagColors[hash % tagColors.length]
}
function EditableTag({ w, tag, remove }: { w: Work; tag: string; remove: () => void }) {
  const { t } = useI18n()
  const at = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false)
  const label = t('tasks.tagColor') + ' · ' + tag
  const color = colorOf(w, tag)
  return (
    <span className="ftTag ftEditTag" data-tint={color}>
      <button
        ref={at}
        type="button"
        title={label}
        aria-label={label}
        aria-expanded={open}
        disabled={w.tasks.invalid.includes(boardFile)}
        onClick={() => show(!open)}
      >
        <i className="ftColorDot" />
        <span className="cut">{tag}</span>
      </button>
      <button
        type="button"
        aria-label={t('tasks.remove') + ' · ' + tag}
        title={t('tasks.remove') + ' · ' + tag}
        onClick={remove}
      >
        <X />
      </button>
      {open && (
        <Popover at={at} name="ftColorPicker" label={label} close={() => show(false)}>
          <strong className="cut">{label}</strong>
          <div>
            {tagColors.map((tint) => (
              <button
                type="button"
                key={tint}
                data-tint={tint}
                aria-label={t(`tasks.color_${tint}`)}
                title={t(`tasks.color_${tint}`)}
                aria-pressed={color === tint}
                onClick={() => {
                  w.tasks.setColor(tag, tint)
                  show(false)
                }}
              >
                <i className="ftColorDot" />
                {color === tint && <Check />}
              </button>
            ))}
          </div>
          <small>{t('tasks.tagAcrossBoard')}</small>
        </Popover>
      )}
    </span>
  )
}
export function Tags({ w, t, change }: PropertyProps) {
  const { t: tr } = useI18n()
  const at = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [open, show] = useState(false)
  const [value, type] = useState('')
  const used = new Set(t.tags.map((x) => x.toLowerCase()))
  const known = open ? uniqueLabels(w.tasks.items.flatMap((x) => x.tags)) : []
  const matches = known
    .filter((x) => !used.has(x.toLowerCase()) && x.toLowerCase().includes(value.trim().toLowerCase()))
    .slice(0, 15)
  function add(value: string) {
    const tags = uniqueLabels([...t.tags, ...value.split(',')])
    if (tags.length !== t.tags.length) change({ tags })
    type('')
    input.current?.focus()
  }
  return (
    <>
      {t.tags.map((tag) => (
        <EditableTag
          key={tag}
          w={w}
          tag={tag}
          remove={() => change({ tags: t.tags.filter((x) => x !== tag) })}
        />
      ))}
      <button
        className="ftProperty"
        type="button"
        ref={at}
        aria-label={tr('tasks.addTag')}
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        {t.tags.length ? <Plus /> : <Tag />}
        {tr('tasks.addTag')}
      </button>
      {open && (
        <Popover
          at={at}
          name="ftTagPop"
          label={tr('tasks.addTag')}
          close={() => {
            type('')
            show(false)
          }}
        >
          <input
            ref={input}
            autoFocus
            aria-label={tr('tasks.taskTag')}
            maxLength={128}
            value={value}
            placeholder={tr('tasks.findTag')}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault()
                e.stopPropagation()
                if (value.trim()) add(value)
                else show(false)
              } else if (e.key === 'ArrowDown') {
                e.preventDefault()
                e.currentTarget.parentElement?.querySelector('button')?.focus()
              }
            }}
          />
          {matches.map((x) => (
            <button key={x} type="button" onClick={() => add(x)}>
              <i className="ftColorDot" data-tint={colorOf(w, x)} />
              <span className="cut">{x}</span>
            </button>
          ))}
          {value.trim() &&
            !used.has(value.trim().toLowerCase()) &&
            !matches.some((x) => x.toLowerCase() === value.trim().toLowerCase()) && (
              <button type="button" onClick={() => add(value)}>
                <Plus />
                <span className="cut">{value.trim()}</span>
              </button>
            )}
          {!matches.length && !value.trim() && <small>{tr('tasks.tagHint')}</small>}
        </Popover>
      )}
    </>
  )
}
