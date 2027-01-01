import { imageTypes, maxImageBytes } from '@fledgent/contracts'
import { ImagePlus, X } from 'lucide-react'
import type { EditorView } from 'prosemirror-view'
import { useRef, useState, type RefObject } from 'react'
import { Layer } from '../../components/Layer'
import { insertImages, type Images } from '../../components/writing/images'
import { Writing } from '../../components/writing/Writing'
import { useI18n } from '../../i18n/I18nProvider'
import { escapeKey, keyName } from '../../lib/keys'
import { keepStepImages, taskImages, type Drafts } from './images'
import { follow, Mentions, trigger, type Trigger } from './Mentions'
import type { Work } from './work'

type Props = {
  w: Work
  /** The file of the task. */
  name: string
  value: string
  label: string
  placeholder: string
  change: (value: string) => void
  pick?: (name: string) => void
  editor?: RefObject<EditorView | null>
  /** Images of a task or step before it is added. */
  drafts?: Drafts
  line?: boolean
  focus?: boolean
  entered?: () => void
  left?: () => void
  /** Keys that the list of what can be mentioned does not need. */
  keys?: (e: KeyboardEvent, view: EditorView) => boolean
}

/** Text of a task. `@` leads to files, sessions and other tasks, and images can be pasted into it. */
export function TaskText({ w, name, drafts, pick, line = false, ...text }: Props) {
  const { t, fmt } = useI18n()
  const own = useRef<EditorView | null>(null)
  const editor = text.editor ?? own
  const picker = useRef<HTMLInputElement>(null)
  const [at, menu] = useState<Trigger>()
  const [problem, say] = useState<'mentionGone' | 'imageKind' | 'imageFailed'>()
  const [seen, look] = useState<{ url: string; name: string }>()
  const keys = useRef<((e: KeyboardEvent) => boolean) | undefined>(undefined)
  const kept = taskImages(w, { name }, t('tasks.image'), drafts)
  const images: Images = {
    show: kept.show,
    add(file) {
      const made = kept.add(file)
      if (!made) say('imageKind')
      made?.kept.catch(() => say('imageFailed'))
      return made
    },
    open: (url, name) => look({ url, name }),
  }
  return (
    <Writing
      editor={editor}
      value={text.value}
      label={text.label}
      placeholder={text.placeholder}
      line={line}
      focus={text.focus}
      images={images}
      change={(next) => {
        say(undefined)
        text.change(next)
      }}
      entered={text.entered}
      left={text.left}
      moved={(view) => menu(view?.hasFocus() && !view.composing ? trigger(view) : undefined)}
      keys={(e, view) => !!keys.current?.(e) || !!text.keys?.(e, view)}
      clicked={({ type, attrs }) => {
        if (type.name !== 'mention' || !pick) return false
        say(follow(w, attrs.kind, attrs.id, pick) === false ? 'mentionGone' : undefined)
        return true
      }}
    >
      {!line && (
        <>
          <button
            type="button"
            className="ftAddImage iconBtn small"
            aria-label={t('tasks.addImage')}
            data-tip={t('tasks.addImage')}
            data-tip-detail={t('tasks.addImageHow', { keys: keyName('V') })}
            // The caret stays where the image goes.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => picker.current?.click()}
          >
            <ImagePlus />
          </button>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            accept={Object.values(imageTypes).join()}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])]
              if (editor.current) insertImages(editor.current, files, images, line)
              // The same file can be chosen again after it was removed.
              e.target.value = ''
            }}
          />
        </>
      )}
      {problem && (
        <small role="status">{t(`tasks.${problem}`, { size: fmt.bytes(maxImageBytes) })}</small>
      )}
      {editor.current && at && (
        <Mentions
          view={editor.current}
          w={w}
          current={name}
          at={at}
          keys={keys}
          dismiss={() => menu(undefined)}
        />
      )}
      {seen && (
        <Layer label={seen.name} name="ftImageView" light instead close={() => look(undefined)}>
          <img src={seen.url} alt={seen.name} />
          <button
            type="button"
            className="iconBtn"
            aria-label={t('common.close')}
            data-tip={t('common.close') + ' · ' + escapeKey}
            onClick={() => look(undefined)}
          >
            <X />
          </button>
        </Layer>
      )}
    </Writing>
  )
}

type Field = Omit<Props, 'line' | 'entered' | 'left' | 'keys' | 'change'> & {
  /** The group keeps together what one visit to the text has changed. */
  change: (value: string, group: object) => void
}
/** The text below the title. Escape brings back what was there before. */
export function Description({ change, ...props }: Omit<Field, 'label' | 'placeholder'>) {
  const { t } = useI18n()
  const { value } = props
  const original = useRef({ text: value })
  return (
    <TaskText
      {...props}
      label={t('tasks.taskDescription')}
      placeholder={t('tasks.addADescription')}
      change={(text) => change(text, original.current)}
      entered={() => (original.current = { text: value })}
      keys={(e, view) => {
        if (e.key !== 'Escape') return false
        change(original.current.text, original.current)
        view.dom.blur()
        return true
      }}
    />
  )
}
/** A step of the checklist. It cannot be empty: then its old text comes back. */
export function Step({ change, next, ...props }: Omit<Field, 'placeholder'> & { next: () => void }) {
  const { value } = props
  const original = useRef({ text: value }),
    written = useRef<string>(undefined)
  const [round, anew] = useState(0)
  function restore() {
    if (original.current.text !== value) change(original.current.text, original.current)
    anew(round + 1)
  }
  return (
    <TaskText
      {...props}
      key={round}
      line
      placeholder={props.label}
      change={(text) => {
        written.current = text
        if (text.trim()) change(text, original.current)
      }}
      entered={() => {
        original.current = { text: value }
        written.current = undefined
      }}
      left={() => {
        if (written.current?.trim() === '') restore()
        else if (value !== value.trim()) change(value.trim(), original.current)
      }}
      keys={(e, view) => {
        if (e.key === 'Escape') {
          view.dom.blur()
          restore()
          return true
        }
        if (e.key !== 'Enter') return false
        const empty = written.current?.trim() === ''
        view.dom.blur()
        // With Ctrl it also creates a new task.
        if (e.ctrlKey || e.metaKey) return false
        if (!empty) next()
        return true
      }}
    />
  )
}
/** The next step. Enter adds it and begins another one. Leaving it adds it too. */
export function NewStep({
  add,
  close,
  ...props
}: Pick<Props, 'w' | 'name' | 'drafts'> & { add: (text: string) => void; close: () => void }) {
  const { t } = useI18n()
  const [text, show] = useState('')
  const [images] = useState<Drafts>(() => new Map())
  // Enter can come before the last letter is drawn.
  const written = useRef('')
  function write(next: string) {
    written.current = next
    show(next)
  }
  function finish() {
    const step = written.current.trim()
    if (step) {
      if (!props.drafts) keepStepImages(props.w.tasks, step, images)
      add(step)
    }
    images.clear()
    write('')
    return !!step
  }
  return (
    <TaskText
      {...props}
      drafts={props.drafts ?? images}
      line
      focus
      value={text}
      label={t('tasks.newStep')}
      placeholder={t('tasks.describeTheNextStep')}
      change={write}
      left={() => {
        finish()
        close()
      }}
      keys={(e) => {
        if (e.key === 'Escape') {
          write('')
          close()
          return true
        }
        if (e.key !== 'Enter') return false
        if (e.ctrlKey || e.metaKey) {
          finish()
          return false
        }
        if (!finish()) close()
        return true
      }}
    />
  )
}
