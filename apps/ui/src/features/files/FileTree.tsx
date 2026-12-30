import { translateText } from '@fledgent/i18n'
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  File,
  FileCode,
  FileText,
  Folder,
  FolderOpen,
  Image,
  Music,
  RotateCw,
  Search,
  Video,
  X,
} from 'lucide-react'
import { memo, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { files, finder } from '../../services/api'
import { fileOf, folderOf } from '../preview/model'
import { Tool } from '../preview/Toolbar'
import { useTyped } from '../search/useTyped'
import { Tree, pageSize } from './tree'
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
  path?: string
  pick: (path: string) => void
  refresh: () => void
  hidden: boolean
  edited: ReadonlySet<string>
}

export const FileTree = memo(function FileTree({
  id,
  tree,
  path,
  pick,
  refresh,
  hidden,
  edited,
}: Props) {
  const { t } = useI18n()
  const [text, type] = useState('')
  const [focus, move] = useState(0)
  const query = text.trim()
  const { value, asking } = useTyped(
    query || undefined,
    () => finder.files({ project: id, text: query, count: 120 }),
    { wait: 100, again: (r) => r.reading },
  )
  const visible = useSyncExternalStore(tree.subscribe, tree.snapshot)
  const length = query ? (value?.list.length ?? 0) : visible.length
  const { ref, rows, pixels, scroll, onScroll } = useRows(length, 29)
  const current = Math.min(focus, length - 1)
  const jump = useRef<number | undefined>(undefined)
  const clicked = useRef<string | undefined>(undefined)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!path) {
      void tree.load(tree.root)
      return
    }
    if (clicked.current === path) {
      clicked.current = undefined
      return
    }
    let left = false
    void tree.reveal(path).then((index) => {
      if (left || index === undefined) return
      jump.current = index
      move(index)
      type('')
    })
    return () => {
      left = true
    }
  }, [tree, path])
  useEffect(() => {
    if (jump.current === undefined || hidden || query || !rows.length) return
    scroll(jump.current, true)
    jump.current = undefined
  })
  useEffect(() => {
    if (query || hidden) return
    for (const item of rows) {
      const { dir, index, name } = visible.row(item.index)
      if (!name && !dir.problem && dir.count) void tree.load(dir, Math.floor(index / pageSize))
    }
  })
  function activate(at: number) {
    if (query) {
      const hit = value?.list[at]
      if (hit) {
        type('')
        pick(hit.path)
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
    let go = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: length - 1 }[e.key]
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (current >= 0) activate(current)
      return
    }
    if (!query && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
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
    <aside className="fileSide" hidden={hidden}>
      <div className="fileActions">
        <label className="field">
          <Search />
          <input
            ref={input}
            value={text}
            maxLength={200}
            aria-label={t('preview.findFile')}
            placeholder={t('preview.findFile')}
            onChange={(e) => {
              type(e.target.value)
              move(0)
              ref.current?.scrollTo(0, 0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') type('')
              if (e.key === 'Enter' && query) activate(0)
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                ref.current?.focus()
              }
            }}
          />
          {text && (
            <Tool
              icon={X}
              label={t('common.clearSearch')}
              act={() => {
                type('')
                input.current?.focus()
              }}
            />
          )}
        </label>
        <Tool
          icon={ChevronsDownUp}
          label={t('preview.collapse')}
          act={() => {
            type('')
            tree.collapse()
            move(0)
            scroll(0)
          }}
        />
        <Tool icon={RotateCw} label={t('common.rescan')} act={refresh} />
      </div>
      <div
        className="fileTree"
        role="tree"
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
            const hit = query ? value?.list[at] : undefined
            const row = hit ? undefined : visible.row(at)
            const name = hit ? fileOf(hit.path) : row?.name
            const full = hit?.path ?? row?.path
            const depth = row?.dir.depth ?? 1
            const expanded = row?.folder ? row.dir.children.has(row.index) : undefined
            const Arrow = expanded ? ChevronDown : ChevronRight
            const Icon = row?.folder ? (expanded ? FolderOpen : Folder) : icon(name ?? '')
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
                aria-selected={!!full && path === full}
                aria-expanded={expanded}
                aria-setsize={hit ? length : row?.dir.count || 1}
                aria-posinset={(row?.index ?? at) + 1}
                data-focus={current === at}
                data-empty={!name}
                title={full ?? label}
                style={{ top, paddingLeft: 6 + Math.min(depth - 1, 10) * 13 }}
                onClick={() => {
                  ref.current?.focus({ preventScroll: true })
                  move(at)
                  activate(at)
                }}
              >
                {row?.folder ? <Arrow /> : <i />}
                {name && <Icon />}
                <span className="cut">{label}</span>
                {full && edited.has(full) && <b aria-label={t('preview.unsaved')}>●</b>}
                {hit && <small className="cut">{folderOf(hit.path)}</small>}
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
