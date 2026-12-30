import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceAll,
  replaceNext,
  SearchQuery,
  setSearchQuery,
} from '@codemirror/search'
import { runScopeHandlers, type EditorView, type Panel } from '@codemirror/view'
import {
  ArrowDown,
  ArrowUp,
  CaseSensitive,
  ChevronDown,
  ChevronRight,
  Regex,
  Replace,
  ReplaceAll,
  WholeWord,
  X,
} from 'lucide-react'
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../../i18n/I18nProvider'
import { mac } from '../../lib/keys'

export type Find = { view: EditorView; dom: HTMLElement; query: SearchQuery }

/** CodeMirror owns the query, selection, and matching. Only the controls use React. */
export function findPanel(view: EditorView, show: (panel?: Find) => void): Panel {
  const dom = document.createElement('div')
  dom.className = 'fileFindPanel'
  const sync = () => show({ view, dom, query: getSearchQuery(view.state) })
  return {
    dom,
    top: true,
    mount: sync,
    update({ startState, state }) {
      if (getSearchQuery(startState) !== getSearchQuery(state)) sync()
    },
    destroy: () => show(),
  }
}

export function FindBar({
  panel,
  replacing,
  toggle,
}: {
  panel: Find
  replacing: boolean
  toggle: (on: boolean) => void
}) {
  const { t } = useI18n()
  const { view, dom, query } = panel
  const field = useRef<HTMLInputElement>(null)
  const replacement = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    const input = replacing ? replacement : field
    input.current?.select()
  }, [replacing])
  const options = [
    ['caseSensitive', CaseSensitive, t('preview.matchCase'), 'C'],
    ['wholeWord', WholeWord, t('preview.word'), 'W'],
    ['regexp', Regex, t('preview.regexp'), 'R'],
  ] as const
  function change(patch: Partial<SearchQuery>) {
    const next = new SearchQuery({ ...query, ...patch })
    view.dispatch({ effects: setSearchQuery.of(next) })
  }
  function key(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing) return
    e.stopPropagation()
    if (runScopeHandlers(view, e.nativeEvent, 'search-panel')) {
      e.preventDefault()
      return
    }
    if (e.altKey && !e.ctrlKey && e.metaKey === mac) {
      const match = options.find(([, , , letter]) => e.code === 'Key' + letter)
      if (match) {
        e.preventDefault()
        change({ [match[0]]: !query[match[0]] })
      }
    }
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return
    e.preventDefault()
    if (!query.valid) return
    if (e.target === field.current) (e.shiftKey ? findPrevious : findNext)(view)
    else (e.ctrlKey || e.metaKey ? replaceAll : replaceNext)(view)
  }
  const Toggle = replacing ? ChevronDown : ChevronRight
  return createPortal(
    <div className="fileFind" role="search" onKeyDown={key}>
      <div>
        <button
          className="iconBtn small"
          aria-expanded={replacing}
          aria-label={t('preview.replace')}
          data-tip={t('preview.replace')}
          onClick={() => toggle(!replacing)}
        >
          <Toggle />
        </button>
        <div className="field">
          <input
            ref={field}
            name="search"
            main-field="true"
            value={query.search}
            placeholder={t('preview.find')}
            aria-label={t('preview.find')}
            aria-invalid={!!query.search && !query.valid}
            onChange={(e) => change({ search: e.target.value })}
          />
          {options.map(([flag, Icon, name, letter]) => (
            <button
              key={flag}
              className="iconBtn small"
              aria-pressed={query[flag]}
              aria-label={name}
              data-tip={name + ' · ' + (mac ? '⌥ ⌘ ' : 'Alt ') + letter}
              onClick={() => {
                change({ [flag]: !query[flag] })
                field.current?.focus()
              }}
            >
              <Icon />
            </button>
          ))}
        </div>
        <button
          className="iconBtn small"
          disabled={!query.valid}
          aria-label={t('preview.previous')}
          data-tip={t('preview.previous') + ' · Shift F3'}
          onClick={() => findPrevious(view)}
        >
          <ArrowUp />
        </button>
        <button
          className="iconBtn small"
          disabled={!query.valid}
          aria-label={t('preview.next')}
          data-tip={t('preview.next') + ' · F3'}
          onClick={() => findNext(view)}
        >
          <ArrowDown />
        </button>
        <button
          className="iconBtn small"
          aria-label={t('common.close')}
          data-tip={t('common.close') + ' · Esc'}
          onClick={() => closeSearchPanel(view)}
        >
          <X />
        </button>
      </div>
      {replacing && (
        <div>
          <div className="field">
            <input
              ref={replacement}
              name="replace"
              value={query.replace}
              placeholder={t('preview.replace')}
              aria-label={t('preview.replace')}
              onChange={(e) => change({ replace: e.target.value })}
            />
          </div>
          <button
            className="iconBtn small"
            disabled={!query.valid}
            aria-label={t('preview.replace')}
            data-tip={t('preview.replace')}
            onClick={() => replaceNext(view)}
          >
            <Replace />
          </button>
          <button
            className="iconBtn small"
            disabled={!query.valid}
            aria-label={t('preview.replaceAll')}
            data-tip={t('preview.replaceAll')}
            onClick={() => replaceAll(view)}
          >
            <ReplaceAll />
          </button>
        </div>
      )}
    </div>,
    dom,
  )
}
