import { Cable, FileDiff } from 'lucide-react'
import { memo, useMemo } from 'react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { fileOf, fileSummary, folderOf } from './files'
import { servers, type Session } from './model'
import { filesPort, serversPort, type Open } from './nodes'
import type { Uncommitted } from './source'
import { Count } from './Count'
import { sumOf } from './resources'

/** All files that a session has changed, in one line. The list opens beside the map. */
export const FilesNode = memo(function FilesNode({
  s,
  port,
  open,
  uncommitted,
}: {
  s: Session
  port: Port
  open: Open
  /** What of it is not in a commit. A client does not say which files a command has changed. */
  uncommitted?: Uncommitted
}) {
  const { t } = useI18n()
  const { title, lines, detail } = useMemo(() => {
    if (!s.files.length && uncommitted) {
      const title = t('source.openFiles', { count: uncommitted.count })
      return { title, lines: uncommitted, detail: uncommitted.branch ?? t('source.detached') }
    }
    const { own, title, lines } = fileSummary(s.files, t)
    const folders = new Set(own.map((f) => folderOf(f.path) || './'))
    const detail =
      folders.size > 1
        ? t('running.inFolders', { count: folders.size })
        : (folders.values().next().value ?? t('running.madeFiles'))
    return { title, lines, detail }
  }, [s.files, uncommitted, t])
  // The engine warns about recent overlaps. Older co-edits stay in the file list.
  const clash = !s.ended && s.signs.find((x) => x.kind === 'clash')
  const note = clash
    ? t('running.clashShort', { file: fileOf(clash.what) })
    : uncommitted && s.files.length
      ? t('source.notCommitted', { count: uncommitted.count }) + ' · ' + detail
      : detail
  const show = () =>
    open(
      s.files.length || !uncommitted
        ? { pane: 'files', session: s.id }
        : { pane: 'source', tree: uncommitted.tree },
    )
  return (
    <div
      className="node rnTask rnQuiet"
      data-kind="files"
      {...port(filesPort(s.id))}
      data-move={filesPort(s.id)}
    >
      <button className="rnOpen" aria-label={title + ' · ' + note} onClick={show} />
      <FileDiff />
      <b>{title}</b>
      <small className="cut" data-asks={clash ? true : undefined}>
        {note}
      </small>
      <Count {...lines} act={show} />
    </div>
  )
})

/** The MCP servers of a session. They only wait for their client, so they are one node. */
export const ServersNode = memo(function ServersNode({
  s,
  port,
  open,
}: {
  s: Session
  port: Port
  open: Open
}) {
  const { t, fmt } = useI18n()
  const list = servers(s)
  const ids = new Set(list.map((x) => x.id))
  const sum = sumOf(s.processes.filter((p) => p.task && ids.has(p.task)))
  const title = t('running.kind_server', { count: list.length })
  return (
    <div
      className="node rnTask rnQuiet"
      data-kind="server"
      {...port(serversPort(s.id))}
      data-move={serversPort(s.id)}
    >
      <button
        className="rnOpen"
        aria-label={title}
        onClick={() => open({ pane: 'servers', session: s.id })}
      />
      <Cable />
      <b>{title}</b>
      <small className="cut">{list.map((x) => x.title).join(', ')}</small>
      {sum.count > 0 && <small className="rnLoad">{fmt.bytes(sum.memory)}</small>}
    </div>
  )
})
