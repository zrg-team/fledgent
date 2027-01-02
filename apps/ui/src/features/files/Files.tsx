import type { ProjectFile } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { FileCode, Files as FilesIcon, PanelLeftOpen, RotateCw } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { Splitter } from '../../components/Splitter'
import { useI18n } from '../../i18n/I18nProvider'
import { unseen } from '../../lib/sight'
import { useNarrow } from '../../lib/useNarrow'
import { useSteady } from '../../lib/useSteady'
import { useWanted } from '../../lib/wanted'
import { demo, files } from '../../services/api'
import { Tool } from '../preview/Toolbar'
import { changedFolders, FileTree } from './FileTree'
import { editsFor, hasEdits } from './edits'
import { Reader } from './Reader'
import { Shells } from './Shells'
import { Tree } from './tree'
import { useShells } from './useShells'

type Selection = { path: string; line?: number; previewHash?: string }
const recent = new Map<string, string[]>()
window.addEventListener('beforeunload', (event) => {
  if (hasEdits()) event.preventDefault()
})

/** The page keeps the tree mounted while a narrow window shows the reader. */
export function Files({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { id } = ctx.a
  const page = useRef<HTMLDivElement>(null)
  const narrow = useNarrow(page, 760)
  const [width, resize] = useState(280)
  const [collapsed, collapse] = useState(false)
  const [browse, showTree] = useState(false)
  const [tree] = useState(() => new Tree((...args) => files.list(id, ...args)))
  const [picked, select] = useState<Selection | undefined>(() => {
    const path = recent.get(id)?.[0]
    return path ? { path } : undefined
  })
  const path = picked?.path
  const [reveal, locate] = useState<{ folder: string }>()
  const [edits] = useState(() => editsFor(id, files.save))
  const [edited, mark] = useState(() => edits.paths())
  const [file, open] = useState<ProjectFile>()
  const [problem, fail] = useState<Text>()
  const [revision, refreshMarks] = useState(0)
  const [round, reload] = useState(0)
  const hidden = !!path && (narrow ? !browse : collapsed)
  const split = !hidden && !narrow
  const shells = useShells(id, {
    root: ctx.a.root,
    width: () => {
      const { clientWidth } = page.current!
      return split ? clientWidth - Math.min(width, clientWidth * 0.48) : clientWidth
    },
    pick: (path, line) => actions.pick(path, line),
    fail: ctx.fail,
  })
  useLayoutEffect(() => {
    edits.changed = (saved) => {
      mark(edits.paths())
      if (saved) {
        refreshMarks((n) => n + 1)
        open((old) => (old?.path === saved.path ? saved : old))
      }
    }
    return () => {
      edits.changed = undefined
    }
  }, [edits])
  const flip = () => (narrow ? showTree(!browse) : collapse(!collapsed))
  const actions = useSteady({
    pick(next: string, line?: number, previewHash?: string) {
      locate(undefined)
      shells.fill(false)
      select({ path: next, line, previewHash })
      const previous = recent.get(id) ?? []
      recent.set(id, [next, ...previous.filter((name) => name !== next).slice(0, 19)])
      showTree(false)
    },
    reveal(folder: string) {
      actions.focus('tree')
      locate({ folder })
    },
    saveDraft: (name: string) => edits.save(name),
    save(all = false) {
      for (const name of all ? edits.paths() : path ? [path] : []) void edits.save(name).catch(ctx.fail)
    },
    focus(where: 'editor' | 'tree' | 'search') {
      const editor = where === 'editor'
      if (editor && !path) return
      if (editor || narrow) shells.fill(false)
      if (narrow) showTree(!editor)
      else if (!editor) collapse(false)
      requestAnimationFrame(() => {
        const selector = editor
          ? '.cm-content, .fileLarge'
          : where === 'tree'
            ? '.fileTree'
            : '.fileActions input'
        const target = page.current?.querySelector<HTMLElement>(selector)
        target?.focus({ preventScroll: true })
        if (target instanceof HTMLInputElement) target.select()
      })
    },
    back() {
      actions.focus('editor')
    },
    key(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.isComposing || document.querySelector('dialog[open]')) return
      const target = e.target
      if (
        target instanceof Element &&
        target !== document.body &&
        !page.current?.contains(target) &&
        !target.closest('.agentTabs [aria-selected="true"]')
      )
        return
      // A shell has its own use for most keys, such as Ctrl+P. Only these lead out of it.
      const leaves = e.metaKey || e.code === (e.shiftKey ? 'KeyE' : 'Digit1') || e.code === 'Backquote'
      if (!leaves && target instanceof Element && target.closest('.terminalBox')) return
      if (e.ctrlKey && !e.altKey && e.code === 'Backquote') {
        if (e.shiftKey) void shells.acts.start()
        else if (shells.acts.toggle()) actions.focus(path ? 'editor' : 'tree')
      } else if (!e.altKey && !e.shiftKey && e.code === 'KeyP') actions.focus('search')
      else if (!e.altKey && e.shiftKey && e.code === 'KeyE') actions.focus('tree')
      else if (!e.altKey && !e.shiftKey && e.code === 'Digit1') actions.focus('editor')
      else if (!e.altKey && !e.shiftKey && e.code === 'KeyB') {
        if (path) {
          flip()
          actions.focus(hidden ? 'tree' : 'editor')
        }
      } else if (!e.altKey && !e.shiftKey && e.code === 'KeyS') actions.save()
      else return
      e.preventDefault()
      e.stopPropagation()
    },
    root: ctx.a.root,
    copy: ctx.copy,
    fail: ctx.fail,
    terminal(folder: string) {
      if (narrow) showTree(false)
      void shells.acts.start(undefined, folder)
    },
    changed(before: string | undefined, after: string | undefined, folder: boolean) {
      refreshMarks((n) => n + 1)
      const mapped = (item: string) =>
        before && (item === before || item.startsWith(before + '/'))
          ? after && after + item.slice(before.length)
          : item
      recent.set(
        id,
        (recent.get(id) ?? []).flatMap((item) => mapped(item) || []),
      )
      if (path && mapped(path) !== path) {
        const next = mapped(path)
        if (next) actions.pick(next)
        else {
          select(undefined)
          open(undefined)
          locate(undefined)
        }
      } else if (after && !folder) actions.pick(after)
      else if (after) actions.reveal(after)
      else locate(undefined)
    },
    refresh() {
      refreshMarks((n) => n + 1)
      void changedFolders(id, tree, true).catch(ctx.fail)
      if (path && !edits.get(path)) reload((n) => n + 1)
    },
  })
  useEffect(() => {
    window.addEventListener('keydown', actions.key, true)
    return () => window.removeEventListener('keydown', actions.key, true)
  }, [actions])
  useLayoutEffect(() => {
    if (picked && (narrow || !document.activeElement?.matches('.fileTree'))) actions.focus('editor')
  }, [picked])
  useWanted('file', ({ project, path, line, previewHash }) => {
    if (project !== id) return
    if (path.endsWith('/')) actions.reveal(path.slice(0, -1))
    else actions.pick(path, line, previewHash)
  })
  useEffect(() => {
    if (!path) return
    let left = false
    fail(undefined)
    const draft = edits.get(path)
    open(draft?.file)
    if (!draft)
      void files.open(id, path).then(
        (next) => {
          if (!left) open(next)
        },
        (error) => {
          if (!left) fail(toText(error))
        },
      )
    return () => {
      left = true
    }
  }, [id, path, round])
  useEffect(() => {
    if (demo) return
    let stopped = false,
      busy = false
    async function check() {
      if (stopped || busy || unseen()) return
      busy = true
      try {
        if (file && file.path === path && !edits.get(path)) {
          const changes = await files.changes(id, [{ path, stamp: file.stamp }])
          if (!stopped && changes.length && !edits.get(path)) reload((n) => n + 1)
        }
        if (!hidden && !stopped) await changedFolders(id, tree)
      } catch (error) {
        if (!stopped) fail(toText(error))
      } finally {
        busy = false
      }
    }
    const timer = window.setInterval(check, 5000)
    document.addEventListener('visibilitychange', check)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [file, id, path, tree, hidden])
  return (
    <div
      ref={page}
      className="filePage"
      data-split={split}
      style={{
        gridTemplateColumns: split ? 'min(' + width + 'px, 48%) minmax(0, 1fr)' : undefined,
        gridTemplateRows: !shells.open
          ? undefined
          : shells.full
            ? '0 minmax(0, 1fr)'
            : `minmax(0, 1fr) min(${shells.height}px, 80%)`,
      }}
    >
      <FileTree
        {...{ id, tree, path, edited, reveal, revision }}
        tools={actions}
        hidden={hidden || (narrow && shells.full)}
        recent={recent.get(id)}
        pick={actions.pick}
        revealFolder={actions.reveal}
        refresh={actions.refresh}
        back={actions.back}
      />
      <div className="fileMain" hidden={shells.full || (narrow && !hidden)}>
        {split && (
          <Splitter
            resize={(right) =>
              resize(
                Math.max(
                  200,
                  Math.min(page.current!.clientWidth * 0.48, page.current!.clientWidth - right),
                ),
              )
            }
          />
        )}
        {file && file.path === path ? (
          <Reader
            key={path}
            ctx={ctx}
            file={file}
            line={picked?.line}
            previewHash={picked?.previewHash}
            others={{ hidden, flip }}
            edits={edits}
            save={actions.save}
            reveal={actions.reveal}
            reload={() => reload((n) => n + 1)}
          />
        ) : (
          <div className="pvEmpty pvFile">
            {path ? <FileCode /> : <FilesIcon />}
            {problem ? (
              <Notice kind="warn">{translateText(problem, t)}</Notice>
            ) : (
              <h2>{t(path ? 'common.reading' : 'preview.selectFile')}</h2>
            )}
            <span className="flex">
              {hidden && <Tool icon={PanelLeftOpen} label={t('preview.showList')} act={flip} />}
              {problem && <Tool icon={RotateCw} label={t('preview.reload')} act={actions.refresh} />}
            </span>
          </div>
        )}
      </div>
      <Shells of={shells} />
    </div>
  )
}
