import { Cable, FileDiff } from 'lucide-react'
import { memo } from 'react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { folderOf, linesOf, ownOf } from './files'
import { servers, type Session } from './model'
import { filesPort, serversPort, type Open } from './nodes'
import { Count } from './Count'
import { sumOf } from './resources'

/** All files that a session has changed, in one line. The list opens beside the map. */
export const FilesNode = memo(function FilesNode({
  s,
  port,
  open,
}: {
  s: Session
  port: Port
  open: Open
}) {
  const { t } = useI18n()
  const own = ownOf(s.files)
  const clash = s.files.filter((f) => f.also)
  const folders = [...new Set(own.map((f) => folderOf(f.path) || './'))]
  const title = t('running.files', { count: own.length })
  return (
    <div
      className="node rnTask rnQuiet"
      data-kind="files"
      {...port(filesPort(s.id))}
      data-move={filesPort(s.id)}
    >
      <button
        className="rnOpen"
        aria-label={title}
        onClick={() => open({ pane: 'files', session: s.id })}
      />
      <FileDiff />
      <b>{title}</b>
      {clash.length > 0 ? (
        <small className="cut" data-asks>
          {t('running.clashShort', { file: clash[0]!.path.split('/').at(-1)! })}
        </small>
      ) : (
        <small className="cut">
          {folders.length > 1 ? t('running.inFolders', { count: folders.length }) : folders[0]}
        </small>
      )}
      <Count {...linesOf(own)} />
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
  const sum = sumOf(s.processes.filter((p) => list.some((x) => x.id === p.task)))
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
      <small className="rnLoad">{fmt.bytes(sum.memory)}</small>
    </div>
  )
})
