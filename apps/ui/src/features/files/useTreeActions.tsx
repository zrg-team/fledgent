import type { FileAction } from '@fledgent/contracts'
import { toText, translateText } from '@fledgent/i18n'
import {
  ClipboardPaste,
  Copy,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Link,
  Pencil,
  Scissors,
  SquareTerminal,
  Trash2,
} from 'lucide-react'
import { useRef, useState, type KeyboardEvent, type MouseEvent, type RefObject } from 'react'
import { Confirm } from '../../components/Confirm'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { keyName, mac } from '../../lib/keys'
import { files } from '../../services/api'
import { fileOf, folderOf } from '../preview/model'
import { join } from './tree'
import { useTreeDrag } from './useTreeDrag'

export type TreeTools = {
  root: string
  pick: (path: string) => void
  saveDraft: (path: string) => Promise<void>
  copy: (text: string) => void
  fail: (error: unknown) => void
  terminal: (path: string) => void
  changed: (before: string | undefined, after: string | undefined, folder: boolean) => void
}
export type Item = { path: string; folder: boolean }
export const rootItem: Item = { path: '', folder: true }
const folderFor = (item: Item) => (item.folder ? item.path : folderOf(item.path))
type Naming = { action: 'newFile' | 'newFolder' | 'rename'; item: Item }
type Clip = { item: Item; cut: boolean }

export function useTreeActions(
  id: string,
  tools: TreeTools,
  edited: ReadonlySet<string>,
  ref: RefObject<HTMLDivElement | null>,
  reload: (parents: Set<string>) => Promise<void>,
) {
  const { t } = useI18n()
  const [menu, show] = useState<{ item: Item; x: number; y: number }>()
  const anchor = useRef<HTMLSpanElement>(null)
  const [naming, name] = useState<Naming>()
  const [clip, setClip] = useState<Clip>()
  const [confirm, ask] = useState<{ item: Item; target?: string }>()
  const [error, problem] = useState<string>()
  const [busy, wait] = useState(false)
  const focus = () => ref.current?.focus({ preventScroll: true })
  const close = () => {
    show(undefined)
    name(undefined)
    ask(undefined)
    problem(undefined)
    focus()
  }
  const begin = (action: Naming['action'], item: Item) => {
    problem(undefined)
    name({ action, item })
  }
  const affected = (path: string) =>
    [...edited].filter((key) => key === path || key.startsWith(path + '/'))
  const drafts = confirm ? affected(confirm.item.path) : []
  async function saveDrafts() {
    wait(true)
    problem(undefined)
    try {
      for (const path of drafts) await tools.saveDraft(path)
    } catch (e) {
      problem(translateText(toText(e), t))
    } finally {
      wait(false)
    }
  }
  async function apply(action: FileAction, item: Item, target?: string) {
    if (busy) return false
    if ((action === 'move' || action === 'trash') && affected(item.path).length) {
      name(undefined)
      problem(undefined)
      ask({ item, target })
      return false
    }
    wait(true)
    try {
      const result = await files.manage(id, action, item.path, target)
      if (action === 'reveal') return true
      const before = action === 'move' || action === 'trash' ? item.path : undefined
      if (before && clip && (clip.item.path === before || clip.item.path.startsWith(before + '/')))
        setClip(undefined)
      const parents = new Set([folderOf(result)])
      if (before) parents.add(folderOf(before))
      await reload(parents)
      tools.changed(before, action === 'trash' ? undefined : result, item.folder)
      return true
    } catch (e) {
      if (naming || confirm) problem(translateText(toText(e), t))
      else tools.fail(e)
      return false
    } finally {
      wait(false)
    }
  }
  async function submit(value: string) {
    if (!naming || !value) return
    const { item, action } = naming
    if (/[/\\]/.test(value) || ['.', '..'].includes(value)) return problem(t('errors.fileInvalid'))
    const rename = action === 'rename'
    const path = join(rename ? folderOf(item.path) : folderFor(item), value)
    if (rename && path === item.path) return close()
    const ok = rename
      ? await apply('move', item, path)
      : await apply(action, { path, folder: action === 'newFolder' })
    if (ok) close()
  }
  async function paste({ item, cut }: Clip, folder: string, drag = false) {
    const base = fileOf(item.path)
    const target = join(folder, base)
    if (target === item.path && cut) return
    if (folder === item.path || folder.startsWith(item.path + '/')) throw Error(t('errors.fileInvalid'))
    if (!cut && target === item.path) {
      const dot = item.folder ? -1 : base.lastIndexOf('.')
      const stem = dot > 0 ? base.slice(0, dot) : base
      const ext = base.slice(stem.length)
      for (let n = 1; n <= 100; n++) {
        const next =
          (n === 1
            ? t('preview.duplicate', { name: stem })
            : t('preview.duplicateN', { name: stem, n })) + ext
        const page = await files.list(id, folder, 0, next, true)
        if (page.index === undefined) {
          await apply('copy', item, join(folder, next))
          return
        }
      }
      throw Error(t('errors.fileExists'))
    }
    if (cut && drag) ask({ item, target })
    else await apply(cut ? 'move' : 'copy', item, target)
  }
  const drag = useTreeDrag(
    ref,
    (item, folder, copy) => void paste({ item, cut: !copy }, folder, true).catch(tools.fail),
  )
  function context(e: MouseEvent, item: Item) {
    e.stopPropagation()
    e.preventDefault()
    if (busy) return
    name(undefined)
    problem(undefined)
    focus()
    show({ item, x: e.clientX, y: e.clientY })
  }
  function key(e: KeyboardEvent, item: Item) {
    if (busy || e.altKey) return false
    const cmd = mac ? e.metaKey : e.ctrlKey
    if (cmd && e.code === 'KeyV' && clip) void paste(clip, folderFor(item)).catch(tools.fail)
    else if (e.key === 'Escape' && clip) setClip(undefined)
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      const rect = ref.current?.querySelector('[data-focus="true"]')?.getBoundingClientRect()
      show({ item, x: rect?.left ?? 10, y: rect?.bottom ?? 10 })
    } else if (!item.path) return false
    else if (cmd && (e.code === 'KeyC' || e.code === 'KeyX')) setClip({ item, cut: e.code === 'KeyX' })
    else if (e.key === 'F2' || (mac && e.key === 'Enter')) begin('rename', item)
    else if (e.key === 'Delete' || (mac && cmd && e.key === 'Backspace')) ask({ item })
    else return false
    e.preventDefault()
    e.stopPropagation()
    return true
  }
  const item = menu?.item ?? rootItem
  const folder = folderFor(item)
  const root = tools.root
  const separator = root.includes('\\') ? '\\' : '/'
  const absolute = item.path
    ? root.replace(/[/\\]$/, '') + separator + item.path.replaceAll('/', separator)
    : root
  const initial = naming?.action === 'rename' ? fileOf(naming.item.path) : ''
  const parent =
    naming && (naming.action === 'rename' ? folderOf(naming.item.path) : folderFor(naming.item))
  const moving = confirm?.target !== undefined
  const renaming = confirm?.target !== undefined && fileOf(confirm.target) !== fileOf(confirm.item.path)
  const confirmLabel = t(renaming ? 'preview.rename' : moving ? 'preview.move' : 'preview.trash')
  const controls = (
    <>
      {naming && (
        <form
          className="fileNameEdit"
          onSubmit={(e) => {
            e.preventDefault()
            void submit(String(new FormData(e.currentTarget).get('filename') ?? ''))
          }}
        >
          <small className="cut">
            {t(`preview.${naming.action}`)} · {parent || t('preview.projectRoot')}
          </small>
          <input
            key={initial}
            name="filename"
            autoFocus
            aria-label={t(`preview.${naming.action}`)}
            defaultValue={initial}
            disabled={busy}
            onFocus={(e) =>
              e.target.setSelectionRange(
                0,
                !naming.item.folder && initial.lastIndexOf('.') > 0
                  ? initial.lastIndexOf('.')
                  : initial.length,
              )
            }
            onKeyDown={(e) => {
              if (e.key === 'Escape') close()
            }}
            onChange={() => problem(undefined)}
          />
          {error && <small role="alert">{error}</small>}
          <button type="button" onClick={close} disabled={busy}>
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={busy}>
            {t('common.save')}
          </button>
        </form>
      )}
      {menu && (
        <>
          <span ref={anchor} className="fileMenuAnchor" style={{ left: menu.x, top: menu.y }} />
          <Popover
            at={anchor}
            label={t('preview.treeMenu')}
            role="menu"
            name="fileMenu"
            close={() => show(undefined)}
          >
            <div
              onClick={() => {
                show(undefined)
                focus()
              }}
            >
              <button role="menuitem" onClick={() => begin('newFile', item)}>
                <FilePlus2 />
                {t('preview.newFile')}
              </button>
              <button role="menuitem" onClick={() => begin('newFolder', item)}>
                <FolderPlus />
                {t('preview.newFolder')}
              </button>
              <hr />
              <button role="menuitem" onClick={() => void apply('reveal', item)}>
                <FolderOpen />
                {t('preview.reveal')}
              </button>
              <button role="menuitem" onClick={() => tools.terminal(folder)}>
                <SquareTerminal />
                {t('preview.terminalHere')}
              </button>
              <hr />
              {item.path && (
                <>
                  <button role="menuitem" onClick={() => setClip({ item, cut: true })}>
                    <Scissors />
                    {t('preview.cutFile')}
                    <kbd aria-hidden="true">{keyName('X')}</kbd>
                  </button>
                  <button role="menuitem" onClick={() => setClip({ item, cut: false })}>
                    <Copy />
                    {t('common.copy')}
                    <kbd aria-hidden="true">{keyName('C')}</kbd>
                  </button>
                </>
              )}
              <button
                role="menuitem"
                disabled={!clip}
                onClick={() => clip && void paste(clip, folder).catch(tools.fail)}
              >
                <ClipboardPaste />
                {t('preview.paste')}
                <kbd aria-hidden="true">{keyName('V')}</kbd>
              </button>
              <hr />
              <button role="menuitem" onClick={() => tools.copy(absolute)}>
                <Link />
                {t('preview.copyPath')}
              </button>
              {item.path && (
                <>
                  <button role="menuitem" onClick={() => tools.copy(item.path)}>
                    <Link />
                    {t('preview.copyRelative')}
                  </button>
                  <hr />
                  <button role="menuitem" onClick={() => begin('rename', item)}>
                    <Pencil />
                    {t('preview.rename')}
                    <kbd aria-hidden="true">{mac ? '↵' : 'F2'}</kbd>
                  </button>
                  <button role="menuitem" className="danger" onClick={() => ask({ item })}>
                    <Trash2 />
                    {t('preview.trash')}
                    <kbd aria-hidden="true">{mac ? '⌘ ⌫' : 'Del'}</kbd>
                  </button>
                </>
              )}
            </div>
          </Popover>
        </>
      )}
      {confirm && (
        <Confirm
          title={confirmLabel}
          action={confirmLabel}
          icon={renaming ? Pencil : moving ? FolderOpen : Trash2}
          close={() => {
            if (!busy) close()
          }}
          disabled={busy || !!drafts.length}
          problem={error}
          extra={
            !!drafts.length && (
              <button className="btn primary" disabled={busy} onClick={saveDrafts}>
                {t('preview.saveAffected', { count: drafts.length })}
              </button>
            )
          }
          run={() => apply(moving ? 'move' : 'trash', confirm.item, confirm.target)}
        >
          <p>
            {confirm.target === undefined
              ? t('preview.trashConfirm', { name: confirm.item.path })
              : renaming
                ? t('preview.renameTo', { name: confirm.item.path, target: confirm.target })
                : t('preview.moveHere', {
                    name: confirm.item.path,
                    folder: folderOf(confirm.target) || t('preview.projectRoot'),
                  })}
          </p>
          {!moving && confirm.item.folder && <p>{t('preview.trashFolder')}</p>}
          {!!drafts.length && (
            <>
              <p>{t('preview.saveFirst')}</p>
              {drafts.map((path) => (
                <div key={path} className="between">
                  <code style={{ overflowWrap: 'anywhere' }}>{path}</code>
                  <button
                    className="btn small"
                    disabled={busy}
                    onClick={() => {
                      close()
                      tools.pick(path)
                    }}
                  >
                    {t('preview.reviewEdit')}
                  </button>
                </div>
              ))}
              {error && <p role="alert">{error}</p>}
            </>
          )}
        </Confirm>
      )}
      {drag.hint}
    </>
  )
  return { controls, begin, context, key, drag, cut: clip?.cut ? clip.item.path : undefined, busy }
}
