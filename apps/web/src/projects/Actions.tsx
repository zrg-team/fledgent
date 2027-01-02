import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import type { ProjectHost } from '../../../ui/src/services/host'
import { useI18n } from '../../../ui/src/i18n/I18nProvider'
import { text } from '../text'
import { planCopy, type Copy, type transfers } from './transfer'

export function actions(
  service: ReturnType<typeof transfers>,
): Pick<ProjectHost, 'ProjectPicker' | 'Export'> {
  const ProjectPicker: ProjectHost['ProjectPicker'] = ({ pick, choose }) => {
    const t = text(useI18n().locale)
    const job = useRef<AbortController | null>(null)
    const [progress, setProgress] = useState<number>()
    const [error, fail] = useState('')
    const [planned, review] = useState<Copy>()
    const skipped = planned?.skipped ?? []
    const input = useRef<HTMLInputElement>(null)
    useEffect(() => () => job.current?.abort(), [])
    useImperativeHandle(pick, () => () => {
      if (!job.current) input.current?.click()
    })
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
        if (!task.signal.aborted) choose(root)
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
      <div className="webImport">
        <small>{t.note}</small>
        <input
          hidden
          type="file"
          multiple
          {...{ webkitdirectory: '' }}
          ref={input}
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? [])
            e.currentTarget.value = ''
            review(undefined)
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
        {progress !== undefined ? (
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
          planned && (
            <div className="flex">
              <button className="btn small primary" onClick={() => void copy()}>
                {t.done}
              </button>
              <button className="btn small ghost" onClick={() => review(undefined)}>
                {t.cancel}
              </button>
            </div>
          )
        )}
      </div>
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
  return { ProjectPicker, Export }
}
