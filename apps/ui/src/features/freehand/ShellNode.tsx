import { clientFacts } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { Terminal } from 'lucide-react'
import type { Ctx } from '../../app/context'
import type { CanvasBoard } from '../../components/canvas/board'
import { useActive, type Port } from '../../components/canvas/useBoard'
import { MainNode, screenLines as lines, type Screen } from '../../components/flow/MainNode'
import { useI18n } from '../../i18n/I18nProvider'
import { toolsCommand } from '../../lib/commands'
import { serverTitle } from '../../lib/servers'
import { commandFor, serverSwaps } from './examples'
import type { Open } from './nodes'
import { listState, type ListState } from './useToolLists'

/** Freehand itself. Its screen shows the Bash commands of the node under the pointer. */
export function ShellNode({
  ctx,
  lists,
  board,
  port,
  open,
}: {
  ctx: Ctx
  lists: Record<string, ListState>
  board: CanvasBoard
  port: Port
  open: Open
}) {
  const { t } = useI18n()
  const { a, client } = ctx,
    active = useActive(board)
  const { replaced } = clientFacts[client].freehand
  const on = a.freehand?.routes?.filter((r) => r.enabled) ?? []

  function screen(): Screen {
    const swap = (name: string) => ({ name, text: commandFor(name, a) })
    const task = replaced.find((x) => active === 'task-' + x.task)
    if (task) return { title: t(`freehand.task_${task.task}`), list: task.names.map(swap) }
    const server = on.find((r) => active === 'server-' + r.key)
    if (server) {
      const calls = serverSwaps(server, t)
      const list = [toolsCommand(server.name), ...(calls ?? []).map((x) => x.command)]
      const shown = list.length > lines ? list.slice(0, lines - 1) : list
      return {
        title:
          serverTitle(server, t) +
          (calls ? ' · ' + t('freehand.serverTools', { count: calls.length }) : ''),
        list: shown.map((text) => ({ text })),
        note: !calls
          ? t(listState(server, lists[server.key], ctx))
          : list.length > shown.length
            ? t('freehand.moreCommands', { count: list.length - shown.length })
            : undefined,
      }
    }
    // One of each kind of work, and one tool of each server.
    const remote = on
      .flatMap((r) => serverSwaps(r, t)?.slice(0, 1) ?? [])
      .slice(0, 2)
      .map(({ name, command }) => ({ name, text: command }))
    const own =
      replaced.length < lines ? replaced.flatMap((x) => x.names) : replaced.map((x) => x.names[0])
    return {
      title: t('freehand.pointHint'),
      list: [...own.slice(0, lines - remote.length).map(swap), ...remote],
    }
  }
  return (
    <MainNode
      icon={Terminal}
      title="Freehand"
      state={a.freehand?.issue ? translateText(a.freehand.issue, t) : t('freehand.oneTool')}
      screen={screen()}
      data-move="shell"
      {...port('shell', 'client')}
      onClick={() => open({ pane: 'shell' })}
    />
  )
}
