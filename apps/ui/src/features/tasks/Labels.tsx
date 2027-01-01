import { useRef, useState, type CSSProperties } from 'react'
import { Check, ChevronsDown, CircleAlert, Pipette, Plus, Tag, X } from 'lucide-react'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import {
  automaticColors,
  boardFile,
  priorities,
  tagColor,
  tagColors,
  uniqueLabels,
  type TagColor,
  type Priority,
  type Task,
} from './model'
import type { Change } from './Editor'
import type { Work } from './work'

type PropertyProps = { w: Work; t: Task; change: Change }

export const priorityKeys = {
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

function colorOf(w: Work, label: string) {
  const key = label.toLowerCase()
  const chosen = w.tasks.colors.get(key)
  if (chosen) return chosen
  let hash = 0
  for (const c of key) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
  return automaticColors[hash % automaticColors.length]
}
function tintProps(color: TagColor) {
  return {
    'data-tint': color,
    style: color.startsWith('#') ? ({ '--ftTint': color } as CSSProperties) : undefined,
  }
}
export function tagTint(w: Work, tag: string) {
  return tintProps(colorOf(w, tag))
}
function CustomColor({
  color,
  seed,
  apply,
}: {
  color: TagColor
  seed: string
  apply: (next: TagColor) => void
}) {
  const { t } = useI18n()
  const [value, setValue] = useState(color.startsWith('#') ? color : '')
  const hex = tagColor('#' + value.trim().replace(/^#/, ''))
  return (
    <div className="ftCustomTint">
      <label title={t('tasks.customColor')}>
        {hex ? <i className="ftColorDot" {...tintProps(hex)} /> : <Pipette />}
        <input
          type="color"
          aria-label={t('tasks.customColor')}
          value={hex ?? seed}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <input
        type="text"
        spellCheck={false}
        autoComplete="off"
        aria-label={t('tasks.hexColor')}
        placeholder={t('tasks.hexColor')}
        value={value}
        aria-invalid={!!value && !hex}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          e.stopPropagation()
          if (hex) apply(hex)
        }}
      />
      <button
        type="button"
        disabled={!hex}
        aria-label={t('tasks.applyColor')}
        title={t('tasks.applyColor')}
        onClick={() => hex && apply(hex)}
      >
        <Check />
      </button>
    </div>
  )
}
function EditableTag({ w, tag, remove }: { w: Work; tag: string; remove: () => void }) {
  const { t } = useI18n()
  const at = useRef<HTMLButtonElement>(null)
  const [picker, show] = useState<{ seed: string }>()
  const label = t('tasks.tagColor') + ' · ' + tag
  const color = colorOf(w, tag)
  function apply(next: TagColor) {
    w.tasks.setColor(tag, next)
    show(undefined)
  }
  return (
    <span className="ftTag ftEditTag" {...tintProps(color)}>
      <button
        ref={at}
        type="button"
        title={label}
        aria-label={label}
        aria-expanded={!!picker}
        disabled={w.tasks.invalid.includes(boardFile)}
        onClick={(e) =>
          show(
            picker
              ? undefined
              : { seed: getComputedStyle(e.currentTarget).getPropertyValue('--ftTint').trim() },
          )
        }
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
      {picker && (
        <Popover at={at} name="ftColorPicker" label={label} close={() => show(undefined)}>
          <strong className="cut">{label}</strong>
          <div className="ftSwatches">
            {tagColors.map((tint) => (
              <button
                type="button"
                key={tint}
                data-tint={tint}
                aria-label={t(`tasks.color_${tint}`)}
                title={t(`tasks.color_${tint}`)}
                aria-pressed={color === tint}
                onClick={() => apply(tint)}
              >
                <i className="ftColorDot" />
                {color === tint && <Check />}
              </button>
            ))}
          </div>
          <CustomColor color={color} seed={picker.seed} apply={apply} />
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
              <i className="ftColorDot" {...tagTint(w, x)} />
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
