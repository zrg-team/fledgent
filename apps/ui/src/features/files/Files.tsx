import type { ProjectFile } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { FileCode, Files as FilesIcon, PanelLeftOpen, RotateCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
import { Reader, drafts } from './Reader'
import { Tree } from './tree'

type Selection = { path: string; line?: number }
const recent = new Map<string, string>()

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
    const path = recent.get(id)
    return path ? { path } : undefined
  })
  const path = picked?.path
  const [edited, mark] = useState(() => new Set(drafts.get(id)?.keys()))
  const [file, open] = useState<ProjectFile>()
  const [problem, fail] = useState<Text>()
  const [round, reload] = useState(0)
  const hidden = !!path && (narrow ? !browse : collapsed)
  const actions = useSteady({
    pick(next: string, line?: number) {
      select({ path: next, line })
      recent.set(id, next)
      showTree(false)
    },
    changed() {
      mark(new Set(drafts.get(id)?.keys()))
    },
    refresh() {
      void changedFolders(id, tree, true).catch(ctx.fail)
      if (path && !drafts.get(id)?.has(path)) reload((n) => n + 1)
    },
  })
  useWanted('file', ({ project, file, line }) => {
    if (project === id) actions.pick(file.path, line)
  })
  useEffect(() => {
    if (!path) return
    let left = false
    fail(undefined)
    const draft = drafts.get(id)?.get(path)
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
        if (file && file.path === path && !drafts.get(id)?.has(path)) {
          const changes = await files.changes(id, [{ path, stamp: file.stamp }])
          if (!stopped && changes.length && !drafts.get(id)?.has(path)) reload((n) => n + 1)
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
  const flip = () => (narrow ? showTree(!browse) : collapse(!collapsed))
  return (
    <div
      ref={page}
      className="filePage"
      style={{
        gridTemplateColumns:
          hidden || narrow ? 'minmax(0, 1fr)' : 'min(' + width + 'px, 48%) minmax(0, 1fr)',
      }}
    >
      <FileTree {...{ id, tree, hidden, path, edited }} pick={actions.pick} refresh={actions.refresh} />
      <div className="fileMain" hidden={narrow && !hidden}>
        {!hidden && !narrow && (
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
            others={{ hidden, flip }}
            changed={actions.changed}
            saved={open}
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
    </div>
  )
}
