import { maxLive, type ResultSession } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { useSame, useShared } from '../../lib/useSteady'
import { FileList } from '../running/details/FileList'
import { FileChange } from '../running/details/FilePane'
import { useWorkRecords, workList } from '../running/useWork'
import { keyOf } from '../terminals/model'

/** Compare concurrent edits in this project, always asking about the open session first. */
export function SessionChanges({ ctx, session }: { ctx: Ctx; session: ResultSession }) {
  const { t } = useI18n()
  const { a, terminals, outside } = ctx
  const active = workList([
    ...terminals.list.flatMap((x) =>
      x.agent === a.id && !x.ended && x.resume ? [{ client: x.client, key: x.resume }] : [],
    ),
    ...outside.list.filter((x) => x.agent === a.id),
  ])
  const id = keyOf(session)
  const first = active.find((x) => keyOf(x) === id) ?? session
  const others = active.filter((x) => keyOf(x) !== id)
  const asked = useShared([first, ...others.slice(0, maxLive - 1)])
  const visible = useSame(asked.map(keyOf))
  const { all, problem } = useWorkRecords(a.id, asked, visible)
  const done = all?.get(id)
  const [path, select] = useState<string>()
  const panel = useRef<HTMLDivElement>(null)
  const file = done?.files.find((x) => x.path === path)
  function show(path?: string) {
    select(path)
    panel.current?.focus()
  }

  if (problem) return <Notice kind="warn">{translateText(problem, t)}</Notice>
  if (!done?.files.length)
    return (
      <div className="pvEmpty">
        <p role="status">{t(done === undefined ? 'preview.looking' : 'preview.noChanges')}</p>
      </div>
    )

  return (
    <div
      ref={panel}
      className={'inspector rnPane' + (file ? ' rnFills' : '')}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (file && e.key === 'Escape') {
          e.stopPropagation()
          show()
        }
      }}
    >
      <div className="pvChangeList" hidden={!!file}>
        <FileList
          s={{ id, files: done.files, partialComparison: others.length >= maxLive }}
          open={(target) => {
            if (target.pane === 'file') show(target.path)
          }}
        />
      </div>
      {file && (
        <FileChange
          key={file.path}
          ctx={ctx}
          asked={asked}
          files={done.files}
          file={file}
          back={() => show()}
          go={show}
        />
      )}
    </div>
  )
}
