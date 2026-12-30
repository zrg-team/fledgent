import { Globe, LoaderCircle, Search as Glass } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { isMain } from '../../app/context'
import type { useController } from '../../app/useController'
import { Choices } from '../../components/Choices'
import { Layer } from '../../components/Layer'
import { Marked } from '../../components/Marked'
import { useI18n } from '../../i18n/I18nProvider'
import { escapeKey, tabKey } from '../../lib/keys'
import { AgentAvatar } from '../agents/AgentAvatars'
import type { Group } from './rank'
import { idOf, useThings, type Scope, type Thing } from './useThings'

/** Where the user has looked last. In a project that is its own things, until they choose the other. */
let last: Scope = 'project'

/**
 * Finds everything by its name, and files and conversations also by what is in them: in the open
 * project, or in the whole app. Ctrl K shows it on every page.
 */
export function Search({ app, close }: { app: ReturnType<typeof useController>; close: () => void }) {
  const { t, fmt } = useI18n()
  const [text, type] = useState(''),
    [selection, select] = useState<{ id: string; at: number }>(),
    [scope, setScope] = useState(last),
    /** The groups that show more than their first rows. */
    [opened, setOpened] = useState<ReadonlySet<Group>>(new Set()),
    /** The user has pressed Enter before the answer was there. */
    [waits, setWaits] = useState(false)
  const id = useId(),
    box = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null)
  const project = isMain(app.page) ? undefined : app.ctx.a
  const { parts, words, first, behind, busy, cut } = useThings(app, text, scope, opened, {
    open: (group) => setOpened((old) => new Set(old).add(group)),
    everywhere: () => lookIn('all'),
  })
  const things = parts.flatMap((p) => p.rows)
  // Follow the best hit until the user chooses a row. Keep that row if its group moves.
  const at = selection ? things.findIndex((x) => idOf(x) === selection.id) : -1,
    chosen = at < 0 ? Math.min(selection?.at ?? 0, things.length - 1) : at,
    current = things[chosen]
  useEffect(() => {
    box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [chosen, current?.key, text, scope])
  useEffect(() => {
    if (!waits || behind) return
    setWaits(false)
    open(current)
  }, [waits, behind])

  function move(at: number) {
    const row = things[at]
    if (row && idOf(row) !== selection?.id) select({ id: idOf(row), at })
  }
  /** Starts again from the first row. */
  function anew() {
    select(undefined)
    setWaits(false)
    setOpened(new Set())
  }
  function lookIn(next: Scope) {
    setScope(next)
    anew()
    input.current?.focus()
  }
  function choose(next: Scope) {
    last = next
    lookIn(next)
  }
  function open(x?: Thing) {
    if (!x) return
    if (!x.stays) close()
    x.run()
  }
  function key(e: KeyboardEvent) {
    // While a word is being put together, these keys belong to the keyboard of the language.
    if (e.nativeEvent.isComposing) return
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step) move((chosen + step + things.length) % (things.length || 1))
    else if (e.key === 'Enter') behind ? setWaits(true) : open(current)
    else if (e.key === 'Tab' && !e.shiftKey && project) choose(scope === 'all' ? 'project' : 'all')
    else return
    e.preventDefault()
  }
  function nameOf(group: Group) {
    if (group === 'here' && project) return project.name
    return t(group === 'files' && first ? 'search.group_recent' : `search.group_${group}`)
  }
  const only = scope === 'project' && project
  const none = !busy && !things.some((x) => x.group !== 'keep' && x.group !== 'wide')
  let n = 0
  return (
    <Layer close={close} label={t('app.search')} name="palette" light>
      <div className="foundBar">
        <span className="foundGlass" data-busy={busy}>
          <Glass />
          <LoaderCircle className="turning" />
        </span>
        <input
          ref={input}
          role="combobox"
          aria-expanded="true"
          aria-controls={id}
          aria-activedescendant={current && id + chosen}
          aria-label={t('app.search')}
          placeholder={only ? t('search.hintIn', { name: only.name }) : t('search.hint')}
          autoComplete="off"
          spellCheck={false}
          maxLength={200}
          value={text}
          onKeyDown={key}
          onChange={(e) => {
            type(e.target.value)
            anew()
          }}
        />
        {project ? (
          <Choices
            label={t('search.scope')}
            chosen={scope}
            choose={choose}
            items={[
              {
                id: 'project',
                name: (
                  <>
                    <AgentAvatar id={project.id} />
                    <span className="cut">{project.name}</span>
                  </>
                ),
                tip: t('search.inProject', { name: project.name }),
              },
              { id: 'all', icon: Globe, tip: t('search.everywhere') },
            ]}
          />
        ) : (
          <kbd>{escapeKey}</kbd>
        )}
      </div>
      <div className="found" id={id} role="listbox" aria-label={t('app.search')} ref={box}>
        {none && !!text.trim() && (
          <p>
            {only
              ? t('search.noneIn', { text: text.trim(), name: only.name })
              : t('search.none', { text: text.trim() })}
          </p>
        )}
        {parts.map(({ group, rows, total }) => (
          <div key={group} role="group" aria-label={nameOf(group)}>
            {group !== 'wide' && (
              <h3 aria-hidden="true">
                {nameOf(group)}
                {total && <em>{fmt.number(total)}</em>}
              </h3>
            )}
            {rows.map((x) => {
              const i = n++
              return (
                <div
                  key={x.key}
                  id={id + i}
                  role="option"
                  aria-selected={i === chosen}
                  data-line={x.line}
                  onPointerMove={() => move(i)}
                  onClick={() => open(x)}
                >
                  <span className="foundFace">{x.face}</span>
                  <span className="cut">
                    <Marked text={x.text} words={words} marks={x.marks} />
                    {x.part && (
                      <span className="foundPart">
                        <Marked text={x.part} words={words} marks={x.partMarks} />
                      </span>
                    )}
                  </span>
                  {x.note && (
                    <small className="cut">
                      <Marked text={x.note} marks={x.noteMarks} />
                    </small>
                  )}
                </div>
              )
            })}
          </div>
        ))}
        {cut && <small className="foundCut">{t('search.cut')}</small>}
      </div>
      <footer>
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd>
          {t('search.choose')}
        </span>
        <span>
          <kbd>↵</kbd>
          {t('search.open')}
        </span>
        {project && (
          <span>
            <kbd>{tabKey}</kbd>
            {t(only ? 'search.lookAll' : 'search.lookHere')}
          </span>
        )}
      </footer>
    </Layer>
  )
}
