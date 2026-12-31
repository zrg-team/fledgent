import {
  maxMemory,
  maxSearchWords,
  maxToldText,
  memoryKinds,
  type MemoryFull,
  type MemoryKind,
} from '@fledgent/contracts'
import { translateText, type Text } from '@fledgent/i18n'
import { Check } from 'lucide-react'
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { Notice } from '../../components/Notice'
import { Pick } from '../../components/Pick'
import { useI18n } from '../../i18n/I18nProvider'
import type { PlaceItem } from './Composer'
import { kindIcons } from './kinds'

export type Draft = {
  kind: MemoryKind
  place: string
  title: string
  text: string
  /** Other words that it is found by. Null where there is no place for them. */
  search: string | null
  /** The version that it was made from. */
  seen: string
}

/** Changes a memory: its words, what it is about, and where it counts. */
export function MemoryEditor({
  full,
  draft: d,
  places,
  busy,
  problem,
  change,
  save,
  leave,
}: {
  full: MemoryFull
  draft: Draft
  /** Where it can count. */
  places: PlaceItem[]
  busy: boolean
  problem: Text
  change: (draft: Draft) => void
  save: () => Promise<void>
  leave: () => void
}) {
  const { t, fmt } = useI18n()
  const field = useRef<HTMLTextAreaElement>(null)
  const card = full.card!
  const ready = !!d.text.trim() && !busy
  // What Fledgent has to tell a session has less room than a file.
  const told = full.copies.some((c) => c.how === 'told') && d.place === card.place
  const most = told ? maxToldText : maxMemory
  useLayoutEffect(() => {
    const el = field.current!
    // The panel would jump to its top while the field has no height.
    const panel = el.closest('.inspector'),
      top = panel?.scrollTop ?? 0
    el.style.height = '0'
    el.style.height = el.scrollHeight + 2 + 'px'
    if (panel) panel.scrollTop = top
  }, [d.text])
  useLayoutEffect(() => {
    const el = field.current!
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])
  function key(e: KeyboardEvent) {
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    if (ready) void save()
  }
  return (
    <form
      className="form"
      onKeyDown={key}
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) void save()
      }}
    >
      <label className="formPart">
        <span className="formName">{t('memory.titleField')}</span>
        <input
          maxLength={200}
          value={d.title}
          placeholder={card.title}
          onChange={(e) => change({ ...d, title: e.target.value })}
        />
      </label>
      <label className="formPart">
        <span className="formName">{t('memory.textField')}</span>
        <textarea
          ref={field}
          maxLength={most}
          value={d.text}
          onChange={(e) => change({ ...d, text: e.target.value })}
        />
        {d.text.length > most * 0.8 && (
          <small>{t('memory.chars', { count: fmt.number(d.text.length), max: fmt.number(most) })}</small>
        )}
      </label>
      {d.search !== null && (
        <label className="formPart">
          <span className="formName">{t('memory.searchField')}</span>
          <input
            maxLength={maxSearchWords}
            value={d.search}
            placeholder={t('memory.searchHint')}
            onChange={(e) => change({ ...d, search: e.target.value })}
          />
          <small>{t('memory.searchAbout')}</small>
        </label>
      )}
      <div className="formPair even">
        <div className="formPart">
          <span className="formName">{t('memory.kindOf')}</span>
          <Pick
            label={t('memory.kindOf')}
            chosen={d.kind}
            choose={(kind) => change({ ...d, kind })}
            items={memoryKinds.map((k) => {
              const Icon = kindIcons[k]
              return {
                ...{ id: k as MemoryKind, name: t(`memory.kind_${k}`) },
                ...{ about: t(`memory.kindAbout_${k}`), mark: <Icon /> },
              }
            })}
          />
        </div>
        {!card.member && (
          <div className="formPart">
            <span className="formName">{t('memory.forPlace')}</span>
            <Pick
              label={t('memory.forPlace')}
              chosen={d.place}
              choose={(place) => change({ ...d, place })}
              items={places}
            />
          </div>
        )}
      </div>
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      <div className="memSave">
        <small>{t('memory.saveKeys')}</small>
        <button type="button" className="btn ghost" disabled={busy} onClick={leave}>
          {t('common.cancel')}
        </button>
        <button className="btn primary" disabled={!ready}>
          <Check />
          {t('common.save')}
        </button>
      </div>
    </form>
  )
}
