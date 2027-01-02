import { maxMemory, memoryKinds, type Client, type MemoryKind } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { Brain, CornerDownLeft } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { AppCtx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { Pick } from '../../components/Pick'
import { useI18n } from '../../i18n/I18nProvider'
import { lineKey } from '../../lib/keys'
import { Audience } from './Audience'
import { guessKind } from './guess'
import { kindIcons } from './kinds'
import { able, reached } from './model'
import { notesFor } from '../team/store'
import { reread, usePlace } from './store'

const examples = ['memory.try1', 'memory.try2', 'memory.try3'] as const
/** The browser makes the field as high as its text by itself, see memory.css. */
const fits = CSS.supports('field-sizing', 'content')
/** A click that leaves the field is over by then. What opens or closes later does not move below it. */
const leaving = 240

export type PlaceItem = { id: string; name: string; mark?: ReactNode; about?: string }
/** What was saved, and where it came from on the page. */
export type Saved = {
  id: string
  place: string
  kind: MemoryKind
  clients: Client[]
  from: DOMRect
  /** Only this member has it. */
  member?: string
}

type Draft = { text: string; kind?: MemoryKind; who?: Client[]; place?: string }
/** What somebody has begun to write stays, also when they look at another page. */
const drafts = new Map<string, Draft>()

/** Puts a text into the field of a page. What somebody has begun there stays in front of it. */
export function begin(of: string, text: string) {
  const old = drafts.get(of)
  drafts.set(of, { ...old, text: old ? old.text.trimEnd() + '\n' + text : text })
}

/**
 * One line to tell the agents something. The rest follows from the text and the place, shows as soon
 * as somebody writes, and can be chosen differently. It opens over the page, so nothing moves.
 */
export function Composer({
  ctx,
  of,
  hint,
  place: usual,
  places,
  here,
  only,
  member,
  eager,
  saved,
}: {
  ctx: AppCtx
  /** The page or the memory where it stands. Each one has a text of its own. */
  of: string
  hint: string
  /** Where it counts as long as nobody chooses another place. */
  place: string
  /** Other places to choose from. Without them it always is this one. */
  places?: PlaceItem[]
  /** The clients on this computer. */
  here: readonly Client[]
  /** It is about what these know, so nobody else can be chosen. It stays open while there is a text. */
  only?: Client[]
  /** It is a note of this member of the team, so there is nothing else to choose. */
  member?: { id: string; name: string }
  /** Somebody has just asked for it, so the cursor is there at once. */
  eager?: boolean
  saved: (what: Saved) => void
}) {
  const { t, fmt } = useI18n()
  const [draft, setDraft] = useState<Draft>(drafts.get(of) ?? { text: '' }),
    [near, setNear] = useState(false),
    [busy, setBusy] = useState(false),
    [problem, setProblem] = useState<Text>('')
  const form = useRef<HTMLFormElement>(null),
    field = useRef<HTMLTextAreaElement>(null),
    button = useRef<HTMLButtonElement>(null),
    timer = useRef(0)
  const { text } = draft,
    some = !!text.trim(),
    place = draft.place ?? usual
  // How it gets to each client there is only needed while somebody writes.
  const { value: page } = usePlace(near || some ? place : undefined),
    ways = page?.ways
  const can = able(here, ways),
    chosen = reached(
      ways,
      (only ?? draft.who ?? can).filter((c) => can.includes(c)),
    )
  const kind = draft.kind ?? guessKind(text)
  const ready = some && (!!member || chosen.length > 0) && !busy

  function write(next: Draft) {
    if (next.text) drafts.set(of, next)
    else drafts.delete(of)
    setDraft(next)
  }
  const back = () => {
    const el = field.current!
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
  }
  useLayoutEffect(() => {
    // To ask for its height, the browser would have to lay out the whole page at once.
    if (fits) return
    const el = field.current!
    el.style.height = '0'
    el.style.height = el.scrollHeight + 'px'
  }, [text])
  useLayoutEffect(() => {
    if (eager) back()
    return () => clearTimeout(timer.current)
  }, [])

  async function save() {
    if (!ready) return
    const from = button.current!.getBoundingClientRect()
    setBusy(true)
    setProblem('')
    try {
      const words = text.trim()
      let id: string | null | undefined
      if (member) {
        const { notes } = await notesFor(place, member.id, { op: 'add', text: words })
        reread()
        id = notes.find((n) => n.own && n.text.trim() === words)?.id
      } else
        ({ id } = await ctx.remember({
          op: 'memorySave',
          ...{ place, kind, text: words, clients: chosen },
        }))
      write({ text: '' })
      if (id)
        saved({ id, place, kind, clients: member ? here.slice() : chosen, from, member: member?.id })
    } catch (e) {
      setProblem(toText(e))
    }
    setBusy(false)
    // The next one can follow at once.
    field.current?.focus({ preventScroll: true })
  }
  function key(e: KeyboardEvent) {
    // While a letter gets its accent, Enter belongs to the keyboard program.
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return
    e.preventDefault()
    void save()
  }
  const { name } = places?.find((p) => p.id === place) ?? {}
  return (
    <div className="memTell">
      <form
        ref={form}
        // On a page, what was begun stays in the line, without the rest that would lie on the list.
        data-open={near || (!!only && some) || undefined}
        data-foot
        onFocus={() => {
          clearTimeout(timer.current)
          setNear(true)
        }}
        onBlur={() => {
          clearTimeout(timer.current)
          timer.current = window.setTimeout(() => {
            setNear(false)
            field.current!.scrollTop = 0
          }, leaving)
        }}
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <label className="memWrite">
          <Brain />
          <textarea
            ref={field}
            rows={1}
            maxLength={maxMemory}
            aria-label={t('memory.addLabel')}
            placeholder={hint}
            value={text}
            onChange={(e) => {
              write({ ...draft, text: e.target.value })
              setProblem('')
            }}
            onKeyDown={key}
          />
          <button
            ref={button}
            className="btn primary"
            disabled={!ready}
            aria-label={t('memory.add')}
            data-tip={t('memory.addKeys')}
          >
            <span>{t('memory.add')}</span>
            <CornerDownLeft />
          </button>
        </label>
        <div className="memTellMore">
          <div>
            {some ? (
              <div className="memTellSet">
                {!member && (
                  <Pick
                    label={t('memory.kindOf')}
                    chosen={kind}
                    choose={(kind) => {
                      write({ ...draft, kind })
                      setTimeout(back)
                    }}
                    items={memoryKinds.map((k) => {
                      const Icon = kindIcons[k]
                      return {
                        ...{ id: k, name: t(`memory.kind_${k}`), about: t(`memory.kindAbout_${k}`) },
                        mark: <Icon />,
                      }
                    })}
                  />
                )}
                {!member && places && name && (
                  <>
                    <span>{t('memory.forWord')}</span>
                    <Pick
                      label={t('memory.forPlace')}
                      chosen={place}
                      choose={(place) => {
                        write({ ...draft, place })
                        setTimeout(back)
                      }}
                      items={places}
                    />
                  </>
                )}
                {!only && !member && (
                  <Audience
                    ways={ways}
                    here={here}
                    chosen={chosen}
                    change={(who) => write({ ...draft, who })}
                  />
                )}
                {member && <small>{t('memory.memberNote', { name: member.name })}</small>}
                <small className="push">
                  {text.length > maxMemory * 0.8 ? (
                    t('memory.chars', { count: fmt.number(text.length), max: fmt.number(maxMemory) })
                  ) : (
                    <>
                      <kbd>{lineKey}</kbd> {t('memory.newLine')}
                    </>
                  )}
                </small>
              </div>
            ) : (
              !only &&
              !member && (
                <div className="memTellTry">
                  <small>{t('memory.tryFirst')}</small>
                  {examples.map((example) => (
                    <button
                      type="button"
                      key={example}
                      // The text comes with the next picture, and then the cursor goes to its end.
                      onClick={() => {
                        write({ ...draft, text: t(example) })
                        setTimeout(back)
                      }}
                    >
                      {t(example)}
                    </button>
                  ))}
                </div>
              )
            )}
          </div>
        </div>
        {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      </form>
    </div>
  )
}
