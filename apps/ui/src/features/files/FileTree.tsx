import { translateText } from '@fledgent/i18n'
import {
  ChevronDown,
  ChevronRight,
  CopyMinus,
  File,
  FileCode,
  FilePlus2,
  FolderPlus,
  FileText,
  Folder,
  FolderOpen,
  History,
  Image,
  Music,
  RefreshCw,
  Search,
  Video,
  X,
} from 'lucide-react'
import { memo, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { keyName } from '../../lib/keys'
import { files, finder } from '../../services/api'
import { fileOf, folderOf } from '../preview/model'
import { Tool } from '../preview/Toolbar'
import { useTyped } from '../search/useTyped'
import { Tree, pageSize } from './tree'
import { badges } from './status'
import { useFileMarks } from './useFileMarks'
import { useTreeActions, rootItem, type TreeTools } from './useTreeActions'
import { useRows } from './useRows'

function icon(name: string) {
  const end = name.split('.').pop()!.toLowerCase()
  if (/^(png|jpe?g|gif|webp|avif|svg|ico)$/.test(end)) return Image
  if (/^(mp4|mov|webm)$/.test(end)) return Video
  if (/^(mp3|aac|wav|flac|ogg)$/.test(end)) return Music
  if (/^(md|txt|log|csv|pdf|docx)$/.test(end)) return FileText
  if (/^(m?[jt]sx?|css|html?|json|go|java|py|sh|rb|cs|cpp|c|rs|toml|ya?ml|sql|vue)$/.test(end))
    return FileCode
  return File
}

type Props = {
  id: string
  tree: Tree
  revision: number
  tools: TreeTools
  path?: string
  recent?: string[]
  reveal?: { folder: string }
  revealFolder: (path: string) => void
  pick: (path: string) => void
  refresh: () => void
  back: () => void
  hidden: boolean
  edited: ReadonlySet<string>
}

export const FileTree = memo(function FileTree({
  id,
  tree,
  path,
  recent,
  reveal,
  revealFolder,
  pick,
  refresh,
  back,
  hidden,
  edited,
  tools,
  revision,
}: Props) {
  const { t } = useI18n()
  const [text, type] = useState('')
  const [quick, showRecent] = useState(false)
  const [focus, move] = useState(0)
  const query = text.trim()
  const { value, asking } = useTyped(
    query || undefined,
    () => finder.files({ project: id, text: query, count: 120 }),
    { wait: 100, again: (r) => r.reading },
  )
  const visible = useSyncExternalStore(tree.subscribe, tree.snapshot)
  const history = quick && !query && recent?.length ? recent : undefined
  const results: { path: string; kind?: string }[] | undefined = query
    ? [...(value?.folders?.list ?? []), ...(value?.list ?? [])].sort((a, b) => b.score - a.score)
    : history?.map((path) => ({ path }))
  const length = results ? results.length : visible.length
  const { ref, rows, pixels, scroll, onScroll } = useRows(length, 29)
  const current = Math.min(focus, length - 1)
  const mark = useFileMarks(id, hidden, revision)
  const manage = useTreeActions(id, tools, edited, ref, async (parents) => {
    type('')
    showRecent(false)
    const dirs = new Set(tree.visible.ranges.map(({ dir }) => dir))
    await Promise.all(
      [...dirs].filter((dir) => parents.has(dir.path)).map((dir) => tree.load(dir, 0, undefined, true)),
    )
  })
  function itemAt(at: number) {
    const hit = results?.[at]
    if (hit) return { path: hit.path, folder: hit.kind === 'folder' }
    const row = !results && at >= 0 && at < length ? visible.row(at) : undefined
    return row?.path
      ? { path: row.path, folder: row.folder }
      : { path: row?.dir.path ?? '', folder: true }
  }
  const hovered = manage.drag.folder
  useEffect(() => {
    if (!hovered || results) return
    const timer = setTimeout(() => {
      const row = ref.current?.querySelector<HTMLElement>('[data-drop="true"][aria-expanded="false"]')
      if (!row || row.dataset.treePath !== hovered) return
      const { dir, index } = tree.visible.row(Number(row.id.slice('file-row-'.length)))
      if (!dir.children.has(index)) tree.toggle(dir, index)
    }, 650)
    return () => clearTimeout(timer)
  }, [hovered, results, tree])
  const jump = useRef<number | undefined>(undefined)
  const clicked = useRef<string | undefined>(undefined)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const target = reveal?.folder ?? path
    if (!target) {
      void tree.load(tree.root)
      return
    }
    if (!reveal && clicked.current === path) {
      clicked.current = undefined
      return
    }
    let left = false
    void tree.reveal(target).then((index) => {
      if (left || index === undefined) return
      const row = tree.visible.row(index)
      if (reveal && row.folder && !row.dir.children.has(row.index)) tree.toggle(row.dir, row.index)
      jump.current = index
      move(index)
      type('')
    })
    return () => {
      left = true
    }
  }, [tree, path, reveal])
  useEffect(() => {
    if (jump.current === undefined || hidden || results || !rows.length) return
    scroll(jump.current, true)
    jump.current = undefined
  })
  useEffect(() => {
    if (results || hidden) return
    for (const item of rows) {
      const { dir, index, name } = visible.row(item.index)
      if (!name && !dir.problem && dir.count) void tree.load(dir, Math.floor(index / pageSize))
    }
  })
  function activate(at: number) {
    if (results) {
      const hit = results[at]
      if (hit) {
        showRecent(false)
        input.current?.blur()
        type('')
        if (hit.kind === 'folder') revealFolder(hit.path)
        else pick(hit.path)
      }
      return
    }
    const row = visible.row(at)
    if (row.dir.problem && !row.name) void tree.load(row.dir, Math.floor(row.index / pageSize))
    else if (row.path) {
      if (row.folder) tree.toggle(row.dir, row.index)
      else {
        if (row.path !== path) clicked.current = row.path
        pick(row.path)
      }
    }
  }
  function key(e: KeyboardEvent) {
    if (e.target === ref.current) {
      const selected = results || (current >= 0 && visible.row(current).path)
      if (manage.key(e, selected ? itemAt(current) : rootItem)) return
    }
    if (e.key === 'Escape') {
      e.stopPropagation()
      showRecent(false)
      type('')
      back()
      return
    }
    let go = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: length - 1 }[e.key]
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (current >= 0) {
        if (!results && !itemAt(current).folder && e.key === 'Enter') ref.current?.blur()
        activate(current)
      }
      return
    }
    if (!results && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      const { dir, index, folder } = visible.row(current)
      if (folder && dir.children.has(index) === (e.key === 'ArrowLeft')) return activate(current)
      if (e.key === 'ArrowRight' && !folder) return
      go = e.key === 'ArrowLeft' ? dir.parent : current + 1
    }
    if (go === undefined || go < 0 || go >= length) return
    e.preventDefault()
    move(go)
    scroll(go)
  }
  return (
    <aside
      className="fileSide"
      data-drop-root={manage.drag.folder === ''}
      hidden={hidden}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) showRecent(false)
      }}
    >
      <div className="fileActions">
        <label className="field">
          <Search />
          <input
            ref={input}
            role="combobox"
            aria-expanded={!!results}
            aria-controls="file-tree"
            aria-haspopup="tree"
            aria-activedescendant={results && current >= 0 ? 'file-row-' + current : undefined}
            value={text}
            maxLength={200}
            aria-label={t('preview.findFile')}
            aria-keyshortcuts="Control+P Meta+P"
            placeholder={t('preview.searchPaths')}
            onFocus={() => {
              showRecent(true)
              move(!query && recent && recent.length > 1 ? 1 : 0)
              ref.current?.scrollTo(0, 0)
            }}
            onChange={(e) => {
              type(e.target.value)
              move(0)
              ref.current?.scrollTo(0, 0)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape' || (results && ['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)))
                key(e)
              else if (e.key === 'ArrowDown') {
                e.preventDefault()
                ref.current?.focus()
              }
            }}
          />
          {text ? (
            <Tool
              icon={X}
              label={t('common.clearSearch')}
              act={() => {
                type('')
                input.current?.focus()
              }}
            />
          ) : (
            <kbd aria-hidden="true">{keyName('P')}</kbd>
          )}
        </label>
        <span className="tmTools">
          <Tool
            icon={FilePlus2}
            label={t('preview.newFile')}
            act={() => manage.begin('newFile', rootItem)}
          />
          <Tool
            icon={FolderPlus}
            label={t('preview.newFolder')}
            act={() => manage.begin('newFolder', rootItem)}
          />
          <Tool icon={RefreshCw} label={t('common.rescan')} act={refresh} />
          <Tool
            icon={CopyMinus}
            label={t('preview.collapse')}
            act={() => {
              showRecent(false)
              type('')
              tree.collapse()
              move(0)
              scroll(0)
            }}
          />
        </span>
      </div>
      {manage.controls}
      <div
        className="fileTree"
        onContextMenu={(e) => manage.context(e, rootItem)}
        aria-busy={manage.busy}
        id="file-tree"
        role="tree"
        data-results={!!results}
        aria-label={t('app.page_files')}
        tabIndex={0}
        aria-activedescendant={rows.some((r) => r.index === current) ? 'file-row-' + current : undefined}
        ref={ref}
        onScroll={onScroll}
        onKeyDown={key}
      >
        {!length && <p>{t(asking || value?.reading ? 'common.reading' : 'preview.noMatches')}</p>}
        <div style={{ height: pixels }}>
          {rows.map(({ index: at, top }) => {
            const hit = results?.[at]
            const row = hit ? undefined : visible.row(at)
            const name = hit ? fileOf(hit.path) : row?.name
            const full = hit?.path ?? row?.path
            const status = full ? mark(full) : undefined
            const folder = row?.folder || hit?.kind === 'folder'
            const description =
              status &&
              (folder && status !== 'ignored'
                ? t('preview.containsChanges')
                : t(`preview.git_${status}`))
            const depth = row?.dir.depth ?? 1
            const expanded = row?.folder ? row.dir.children.has(row.index) : undefined
            const Arrow = expanded ? ChevronDown : ChevronRight
            const Icon =
              row?.folder || hit?.kind === 'folder' ? (expanded ? FolderOpen : Folder) : icon(name ?? '')
            const problem = row?.dir.problem
            const label =
              name ??
              (problem
                ? translateText(problem, t)
                : t(
                    row?.dir.stamp === undefined || row.dir.count ? 'common.reading' : 'preview.noFiles',
                  ))
            return (
              <div
                role="treeitem"
                id={'file-row-' + at}
                key={at}
                aria-level={depth}
                aria-selected={!!full && (reveal?.folder ?? path) === full}
                aria-expanded={expanded}
                aria-setsize={hit ? length : row?.dir.count || 1}
                aria-posinset={(row?.index ?? at) + 1}
                data-focus={current === at}
                data-empty={!name}
                data-tree-path={full}
                data-parent={row?.dir.path}
                data-folder={folder}
                data-status={status}
                data-cut={!!full && full === manage.cut}
                data-drop={!!full && full === manage.drag.folder}
                aria-description={description}
                onContextMenu={(e) => {
                  move(at)
                  manage.context(e, itemAt(at))
                }}
                onPointerDown={(e) => {
                  if (full && !manage.busy) manage.drag.start(e, itemAt(at))
                }}
                title={full ?? label}
                onMouseDown={(e) => {
                  // Keep recent matches mounted until the click has picked one.
                  if (results) e.preventDefault()
                }}
                style={{ top, paddingLeft: 6 + Math.min(depth - 1, 10) * 13 }}
                onDoubleClick={() => {
                  if (!folder) back()
                }}
                onClick={(e) => {
                  if (e.detail && manage.drag.moved.current) return
                  if (e.detail > 1 && folder) return
                  ref.current?.focus({ preventScroll: true })
                  move(at)
                  activate(at)
                }}
              >
                {row?.folder ? <Arrow /> : history ? <History /> : <i />}
                {name && <Icon />}
                <span className="cut">{label}</span>
                {full && edited.has(full) && <b aria-label={t('preview.unsaved')}>●</b>}
                {hit && <small className="cut">{folderOf(hit.path)}</small>}
                {status && status !== 'ignored' && (
                  <span className="fileBadge" title={description} aria-hidden="true">
                    {folder ? '●' : badges[status]}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </aside>
  )
})

/** Check expanded directories in batches. An idle tree costs no repeated directory scans. */
export async function changedFolders(id: string, tree: Tree, fresh = false) {
  const dirs = [...new Set(tree.visible.ranges.map((range) => range.dir))]
  for (let i = 0; i < dirs.length; i += 128) {
    const group = dirs.slice(i, i + 128)
    const changed = fresh
      ? undefined
      : new Set(
          await files.changes(
            id,
            group.map(({ path, stamp }) => ({ path, stamp: stamp ?? '' })),
          ),
        )
    for (const dir of group)
      if (!changed || changed.has(dir.path)) await tree.load(dir, 0, undefined, true)
  }
}
