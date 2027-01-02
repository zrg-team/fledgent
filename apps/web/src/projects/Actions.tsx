import { useEffect, useRef, useState } from 'react'
import { Download, FolderOpen } from 'lucide-react'
import type { ProjectHost } from '../../../ui/src/services/host'
import { useI18n } from '../../../ui/src/i18n/I18nProvider'
import { text } from '../text'
import { planCopy, type Copy, type transfers } from './transfer'

export function actions(
  service: ReturnType<typeof transfers>,
  online: boolean,
): Pick<ProjectHost, 'Import' | 'Export' | 'Status'> {
  function Status() {
    const t = text(useI18n().locale)
    return (
      <p className="webStatus">
        {online ? t.privacy : t.offline} {t.saved}
      </p>
    )
  }
  const Import: ProjectHost['Import'] = ({ ctx, close }) => {
    const t = text(useI18n().locale)
    const job = useRef<AbortController | null>(null)
    const [progress, setProgress] = useState<number>()
    const [error, fail] = useState('')
    const [planned, review] = useState<Copy>()
    const skipped = planned?.skipped ?? []
    const [saved, remember] = useState<string>()
    const [opening, setOpening] = useState(false)
    const input = useRef<HTMLInputElement>(null)
    useEffect(() => () => job.current?.abort(), [])
    async function open(root: string) {
      setOpening(true)
      try {
        const { setupLook } = await import('../../../ui/src/services/api')
        const { name } = await setupLook(root)
        const project = await ctx.addProject({ op: 'create', root, name, client: 'opencode' })
        ctx.openProject(project.id, 'files')
      } catch (e) {
        fail(e instanceof Error ? e.message : t.importError)
        setOpening(false)
      }
    }
    async function copy(files?: File[]) {
      if (job.current) return
      const task = (job.current = new AbortController())
      setProgress(0)
      fail('')
      try {
        const plan = files ? planCopy(files) : planned
        if (!plan) return
        if (files && plan.skipped.length) {
          review(plan)
          return
        }
        const root = await service.importCopy(plan, task.signal, setProgress)
        remember(root)
        await open(root)
      } catch (e) {
        if (!task.signal.aborted)
          fail(
            e instanceof Error &&
              (e.message === 'empty' || e.message === 'path' || e.message === 'changed')
              ? t[e.message]
              : t.importError,
          )
      } finally {
        if (task.signal.aborted) review(undefined)
        job.current = null
        setProgress(undefined)
      }
    }
    return (
      <main className="webImport obHead">
        <FolderOpen size={48} />
        <h1>{t.title}</h1>
        <p>{t.note}</p>
        <p>{online ? t.privacy : t.offline}</p>
        <input
          hidden
          type="file"
          multiple
          {...{ webkitdirectory: '' }}
          ref={input}
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? [])
            e.currentTarget.value = ''
            void copy(files)
          }}
        />
        {error && <p role="alert">{error}</p>}
        {!!skipped.length && (
          <details>
            <summary>
              {t.skipped} ({skipped.length})
            </summary>
            <ul>
              {skipped.slice(0, 100).map((path) => (
                <li key={path}>{path}</li>
              ))}
            </ul>
          </details>
        )}
        {opening ? (
          <p role="status">{t.opening}</p>
        ) : progress !== undefined ? (
          <div role="status">
            <p>
              {t.copying} {progress}%
            </p>
            <progress max={100} value={progress} />
            {progress < 100 && (
              <button className="btn" onClick={() => job.current?.abort()}>
                {t.cancel}
              </button>
            )}
          </div>
        ) : (
          <button
            className="btn primary obLarge"
            onClick={() => (saved ? void open(saved) : planned ? void copy() : input.current?.click())}
          >
            {saved || planned ? t.done : t.choose}
          </button>
        )}
        {!opening && progress === undefined && (
          <button className="btn ghost" onClick={close}>
            {t.cancel}
          </button>
        )}
      </main>
    )
  }
  function Export({ root }: { root: string }) {
    const t = text(useI18n().locale)
    const [busy, wait] = useState(false)
    const [error, fail] = useState(false)
    async function save(tasks: boolean) {
      wait(true)
      fail(false)
      try {
        await service.exportCopy(root, tasks)
      } catch {
        fail(true)
      } finally {
        wait(false)
      }
    }
    return (
      <>
        {[false, true].map((tasks) => (
          <button key={String(tasks)} role="menuitem" disabled={busy} onClick={() => void save(tasks)}>
            <Download />
            {busy ? t.working : tasks ? t.exportTasks : t.download}
          </button>
        ))}
        {error && <p role="alert">{t.exportError}</p>}
      </>
    )
  }
  return { Import, Export, Status }
}
