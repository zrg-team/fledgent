import { clientFacts, type Client } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { Terminal } from 'lucide-react'
import type { Ctx } from '../../app/context'
import type { CanvasBoard } from '../../components/canvas/board'
import { useActive, type Port } from '../../components/canvas/useBoard'
import {
  MainNode,
  screenLines as lines,
  type Screen,
  type ScreenLine,
} from '../../components/flow/MainNode'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import type { Supplied, Supplies } from '../demand/rows'
import { keptIn, type Session } from './counts'
import { commandFor, lookUp, toolsIn, useTool } from './examples'
import type { Open } from './nodes'

/**
 * Freehand itself. Its screen shows how a session uses the node under the pointer: with a Bash command,
 * with one of the two tools that look something up, or with a tool of the client.
 */
export function ShellNode({
  ctx,
  client,
  now,
  supplies: { servers, skills },
  board,
  port,
  open,
}: {
  ctx: Ctx
  client: Client
  now: Session
  supplies: Supplies
  board: CanvasBoard
  port: Port
  open: Open
}) {
  const { t } = useI18n()
  const { a } = ctx,
    active = useActive(board),
    name = { client: names[client] },
    { bash, mode, looksUp } = now
  const { replaced } = clientFacts[client].freehand
  const own = t('freehand.ownTool', name),
    withBash = (tool: string): ScreenLine => ({ name: tool, text: bash ? commandFor(tool, a) : own })

  /** What a session does with a server, as far as there is room. */
  function server({ of: r, way, why, name }: Extract<Supplied, { kind: 'server' }>): Screen {
    const tools = toolsIn(r, t)
    const title = tools ? name + ' · ' + t('mcp.toolCount', { count: tools.length }) : name
    if (way === 'bound') return { title, list: [], note: why }
    const later = way === 'demand',
      list: ScreenLine[] = later ? [{ text: lookUp(now, { server: r.name }) }] : []
    const shown = tools?.slice(0, lines - list.length) ?? []
    list.push(...shown.map((tool) => ({ name: tool.name, text: useTool(now, client, r, tool, later) })))
    const more = (tools?.length ?? 0) - shown.length
    if (more > 0) return { title, list, note: t('freehand.moreTools', { count: more }) }
    return {
      title,
      list,
      note: later ? undefined : (why ?? t(`freehand.way_${way}`, { client: names[client] })),
    }
  }
  function ofSkills(): Screen {
    const used = skills.filter((x) => x.way !== 'off'),
      later = used.filter((x) => x.way === 'demand'),
      shown = (later.length ? later : used).slice(0, lines)
    return {
      title: t('features.skills', { count: used.length }),
      list: shown.map((x) => ({ text: later.length ? lookUp(now, { skill: x.name }) : x.name })),
      note: later.length
        ? undefined
        : t(clientFacts[client].readsSkills ? 'demand.readsSkills' : 'freehand.way_client', name),
    }
  }
  /** Something of everything. */
  function all(): Screen {
    const first = servers.find((x) => x.way !== 'off' && x.way !== 'bound' && toolsIn(x.of, t)?.length),
      skill = skills.find((x) => x.way === 'demand')
    const about = [
      ...(first ? server(first).list.slice(0, 2) : []),
      ...(skill ? [{ text: lookUp(now, { skill: skill.name }) }] : []),
    ]
    // One of each kind of work, or all when there are only a few.
    const each = replaced.map((x) => x.names[0]),
      own = each.length < 3 ? replaced.flatMap((x) => x.names) : each
    return {
      title: t('freehand.pointHint'),
      list: [...own.slice(0, lines - about.length).map(withBash), ...about],
    }
  }
  function screen(): Screen {
    const task = replaced.find((x) => active === 'task-' + x.task)
    if (task) return { title: t(`freehand.task_${task.task}`), list: task.names.map(withBash) }
    const kept = keptIn(client, mode === 'chosen').find((x) => active === 'kept-' + x.task)
    if (kept)
      return {
        title: t(`freehand.kept_${kept.task}`, name),
        list: kept.names.slice(0, lines).map((x) => ({ name: x, text: own })),
        note:
          kept.names.length > lines
            ? t('freehand.moreTools', { count: kept.names.length - lines })
            : undefined,
      }
    const one = servers.find((x) => active === 'server-' + x.id)
    if (one) return server(one)
    return active === 'skills' ? ofSkills() : all()
  }
  const idle = !bash && mode === 'off'
  return (
    <MainNode
      icon={Terminal}
      title="Freehand"
      state={
        a.freehand?.issue
          ? translateText(a.freehand.issue, t)
          : t(
              idle
                ? 'app.auto_off'
                : bash && looksUp
                  ? 'freehand.allTools'
                  : bash
                    ? 'freehand.oneTool'
                    : 'freehand.twoTools',
            )
      }
      screen={screen()}
      data-idle={idle || undefined}
      data-move="shell"
      {...port('shell', idle ? 'client~' : 'client')}
      onClick={() => open({ pane: 'shell' })}
    />
  )
}
