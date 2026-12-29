import { wordsOf } from '@fledgent/contracts'
import { Search as Glass } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { useController } from '../../app/useController'
import { Layer } from '../../components/Layer'
import { Marked } from '../../components/Marked'
import { useI18n } from '../../i18n/I18nProvider'
import { escapeKey } from '../../lib/keys'
import type { Group } from './rank'
import { useThings, type Thing } from './useThings'

/** Finds everything in the app by its name, and opens it. Ctrl K shows it on every page. */
export function Search({ app, close }: { app: ReturnType<typeof useController>; close: () => void }) {
  const { t } = useI18n()
  const [text, look] = useState(''),
    [at, move] = useState(0)
  const list = useId(),
    box = useRef<HTMLDivElement>(null)
  const things = useThings(app, text),
    words = wordsOf(text)
  // Sessions come and go while the list is open.
  const chosen = Math.min(at, things.length - 1)
  useEffect(() => {
    box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [chosen, text])

  function open(x?: Thing) {
    if (!x) return
    close()
    x.run()
  }
  function key(e: KeyboardEvent) {
    // While a word is being put together, these keys belong to the keyboard of the language.
    if (e.nativeEvent.isComposing) return
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step) move((chosen + step + things.length) % (things.length || 1))
    else if (e.key === 'Enter') open(things[chosen])
    else return
    e.preventDefault()
  }
  const nameOf = (group: Group) => (group === 'here' ? app.ctx.a.name : t(`search.group_${group}`))
  const parts: { group: Group; rows: { x: Thing; i: number }[] }[] = []
  things.forEach((x, i) => {
    if (parts.at(-1)?.group !== x.group) parts.push({ group: x.group, rows: [] })
    parts.at(-1)!.rows.push({ x, i })
  })
  return (
    <Layer close={close} label={t('app.search')} name="palette" light>
      <label>
        <Glass />
        <input
          role="combobox"
          aria-expanded="true"
          aria-controls={list}
          aria-activedescendant={things[chosen] && list + chosen}
          aria-label={t('app.search')}
          placeholder={t('search.hint')}
          autoComplete="off"
          spellCheck={false}
          value={text}
          onKeyDown={key}
          onChange={(e) => {
            look(e.target.value)
            move(0)
          }}
        />
        <kbd>{escapeKey}</kbd>
      </label>
      <div className="found" id={list} role="listbox" aria-label={t('app.search')} ref={box}>
        {parts.map(({ group, rows }) => (
          <div key={group} role="group" aria-label={nameOf(group)}>
            <h3 aria-hidden="true">{nameOf(group)}</h3>
            {rows.map(({ x, i }) => (
              <div
                key={x.key}
                id={list + i}
                role="option"
                aria-selected={i === chosen}
                onPointerMove={() => move(i)}
                onClick={() => open(x)}
              >
                <span className="foundFace">{x.face}</span>
                <span className="cut">
                  <Marked text={x.text} words={group === 'keep' ? [] : words} />
                  {x.part && (
                    <span className="foundPart">
                      <Marked text={x.part} words={words} />
                    </span>
                  )}
                </span>
                {x.note && <small className="cut">{x.note}</small>}
              </div>
            ))}
          </div>
        ))}
        {!things.length && <p>{t('search.none', { text: text.trim() })}</p>}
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
      </footer>
    </Layer>
  )
}
