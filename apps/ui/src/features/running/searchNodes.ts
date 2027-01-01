import type {
  Live,
  LiveBuilds,
  LiveContainers,
  LiveService,
  LiveSource,
  LiveStep,
} from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { names } from '../../lib/clients'
import { lastPart } from '../../lib/paths'
import { groupSessions, treePort } from './groups'
import { branches, titleOf, type Session, type Task } from './model'
import { stateOf } from './containers'
import {
  buildsPort,
  containersPort,
  filesPort,
  serversPort,
  servicesPort,
  sourcePort,
  taskPort,
} from './nodes'
import { isOwnRun } from './ownRuns'

export type SearchNode = {
  id: string
  /** Used to reveal a hit even if the checkout or workflow is folded. */
  session?: string
  task?: string
  fields: Record<string, string>
  /** Ancestors in this array. Deep task chains keep the workflow root and nearest parents. */
  parents?: number[]
}

const states = {
  working: 'working',
  waiting: 'waiting needs you',
  idle: 'idle resting',
  unknown: 'unknown running',
}

// A cut through a surrogate pair would make the whole JSON request unreadable by Rust.
const clip = (text: string, limit: number) =>
  text.length <= limit ? text : text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, '')

/** Keep separate values on separate lines. Only copy short display text from the current snapshot. */
function add(node: SearchNode, field: string, value: string | number | null | undefined, limit = 2048) {
  if (!value) return
  const before = node.fields[field]
  const left = limit - (before ? before.length + 1 : 0)
  if (left <= 0) return
  const text = String(value)
  if (text === before || (typeof value === 'number' && text.length > left)) return
  const part = clip(text, left)
  node.fields[field] = before ? before + '\n' + part : part
}

function activity(
  node: SearchNode,
  source: { doing: LiveStep | null; steps: LiveStep[] },
  t: Translator,
) {
  const step = (x: LiveStep) => {
    const label = x.label || t(`running.act_${x.act}`)
    add(node, x.act === 'run' ? 'command' : node.task ? 'task' : 'session', label)
  }
  if (source.doing) step(source.doing)
  for (const x of source.steps.slice(0, 4)) if (x.took !== null) step(x)
}

/** What belongs to the project without a session of its own. */
type Others = {
  containers?: LiveContainers
  builds?: LiveBuilds
  services?: LiveService[]
  source?: LiveSource
}

/** Build a search document for each real port, including folded sessions and tasks. */
export function searchNodes(
  root: string,
  live: Live,
  sessions: Session[],
  t: Translator,
  { containers, builds, services, source }: Others = {},
): SearchNode[] {
  const nodes: SearchNode[] = []
  const indices = new Map<string, number>()
  function insert(id: string, parents?: number[], session?: string, task?: string): SearchNode {
    const existing = indices.get(id)
    if (existing !== undefined) return nodes[existing]
    const node: SearchNode = { id, fields: {} }
    if (session) node.session = session
    if (task) node.task = task
    if (parents) node.parents = parents
    indices.set(id, nodes.length)
    nodes.push(node)
    return node
  }
  const active = sessions.filter((s) => !s.ended)
  const { hosts, places, sources } = groupSessions(active, live.trees, t)
  const folder = insert('folder')
  add(folder, 'project', lastPart(root))
  add(folder, 'project', root)
  add(folder, 'kind', 'project')
  for (const host of hosts) {
    const node = insert(host.id, [0])
    add(node, 'app', host.name)
    add(node, 'kind', 'app')
    const alias = decodeURIComponent(host.id.split(':')[1])
    if (alias !== host.name.toLowerCase()) add(node, 'app', alias)
  }
  for (const place of places) {
    const node = insert(place.id, [0])
    if (place.id === 'runs') {
      add(node, 'folder', t('running.background'))
      add(node, 'kind', 'runs')
    } else if (place.id === 'project') {
      add(node, 'folder', lastPart(root))
      add(node, 'path', root)
      add(node, 'branch', live.branch)
      add(node, 'kind', t('running.folder'))
    } else {
      add(node, 'folder', place.tree ? lastPart(place.tree.path) : place.missing)
      add(node, 'path', place.tree?.path)
      add(node, 'tree', place.tree?.id ?? place.missing)
      add(node, 'tree', place.tree && lastPart(place.tree.path))
      add(node, 'branch', place.tree?.branch)
      add(node, 'kind', t('running.worktree'))
    }
  }

  for (const s of active) {
    const place = isOwnRun(s) ? 'runs' : s.tree ? treePort(s.tree) : 'project'
    const checkout = indices.get(place)!
    const parents = [0, indices.get(sources.get(s.id)!.id)!, checkout]
    const owner = insert(s.id, parents, s.id)
    add(owner, 'kind', 'session')
    for (const value of new Set([
      s.title,
      s.name,
      s.id,
      s.key,
      s.terminal,
      s.prompt && clip(s.prompt, 1024),
    ]))
      add(owner, 'session', value)
    if (!titleOf(s)) add(owner, 'session', t('running.untitled'))
    add(owner, 'client', names[s.client])
    add(owner, 'state', t(`running.state_${s.state}`))
    add(owner, 'state', states[s.state])
    add(owner, 'model', s.model)
    add(owner, 'model', s.effort)
    for (const value of new Set([
      s.memberName,
      s.member?.name,
      s.member?.id,
      s.member?.role,
      s.member?.title,
    ]))
      add(owner, 'member', value)
    add(owner, 'pid', s.pid)
    if (place !== 'runs' && s.branch !== nodes[checkout].fields.branch) add(owner, 'branch', s.branch)
    if (s.folder) {
      const base = nodes[checkout].fields.path
      add(owner, 'folder', s.folder)
      add(owner, 'path', base ? base + '/' + s.folder : s.folder)
    }
    activity(owner, s, t)

    const ancestors = [...parents, indices.get(s.id)!]
    const byTask = new Map<string, SearchNode>()
    function indexTask(task: Task) {
      if (task.ended) return
      const parent = task.parent && byTask.get(task.parent)
      const above = parent ? [...parent.parents!, indices.get(parent.id)!] : [...ancestors]
      const linked = task.tree && indices.get(treePort(task.tree))
      if (typeof linked === 'number' && !above.includes(linked)) above.push(linked)
      // A malformed or very deep chain cannot grow every subsequent request quadratically.
      // Keep the project, app, checkout, session, workflow root and nearest parents.
      if (above.length > 20) above.splice(5, above.length - 20)
      const node = insert(taskPort(s.id, task.id), above, s.id, task.id)
      byTask.set(task.id, node)
      add(node, 'task', task.title)
      add(node, 'task', task.id)
      add(node, 'kind', t(`running.one_${task.kind}`))
      add(node, 'kind', task.kind)
      add(node, 'model', task.model)
      add(node, 'port', task.port)
      if (task.tree && linked === undefined) add(node, 'tree', task.tree)
      if (task.kind === 'program') add(node, 'program', task.title)
      const command = task.kind === 'command' || task.kind === 'monitor' || task.kind === 'program'
      if (command) add(node, 'command', task.detail || task.title, 1024)
      else add(node, 'task', task.detail)
      add(node, command ? 'command' : 'task', task.line)
      for (const phase of task.phases) add(node, 'task', phase.title)
      activity(node, task, t)
    }
    // branches visits parents before their children, even for an out-of-order client log.
    for (const { task, kids } of branches(s)) {
      indexTask(task)
      for (const child of kids) indexTask(child.task)
    }
    if (s.files.length) {
      const node = insert(filesPort(s.id), ancestors, s.id)
      add(node, 'kind', 'files')
      node.fields.file = s.files.map((file) => file.path).join('\n')
    }
    for (const server of s.tasks) {
      if (server.ended || server.kind !== 'server') continue
      const node = insert(serversPort(s.id), ancestors, s.id)
      byTask.set(server.id, node)
      node.fields.kind = t('running.one_server')
      add(node, 'mcp', server.title)
      add(node, 'mcp', server.id)
      add(node, 'command', server.detail)
      add(node, 'port', server.port)
    }
    for (const p of s.processes) {
      const node = (p.task && byTask.get(p.task)) || owner
      if (p.pid !== s.pid || node !== owner) add(node, 'pid', p.pid)
      add(node, 'program', p.name)
      add(node, 'command', p.command)
    }
  }
  if (source?.system) {
    const node = insert(sourcePort, [0])
    add(node, 'kind', t('source.title'))
    add(node, 'kind', source.system)
    for (const place of source.places) {
      add(node, 'branch', place.branch)
      add(node, 'folder', lastPart(place.id ? place.path : root))
      for (const c of [...place.commits, ...place.incoming]) {
        add(node, 'commit', c.title)
        add(node, 'commit', c.id.slice(0, 7))
      }
    }
    // What the log of a session names is found at the session.
    const known = new Set(sessions.flatMap((s) => s.files.map((f) => f.path)))
    node.fields.file = source.places
      .flatMap((place) => place.files.map((f) => f.path).filter((path) => !known.has(path)))
      .join('\n')
      .slice(0, 40000)
  }
  if (builds?.runs.length) {
    const node = insert(buildsPort, [0])
    add(node, 'kind', t('builds.title'))
    for (const b of builds.runs) {
      for (const value of [b.name, b.title, b.commit]) add(node, 'build', value)
      add(node, 'branch', b.branch)
      add(node, 'state', t(`builds.state_${b.state}`))
    }
  }
  if (services?.length) {
    const node = insert(servicesPort, [0])
    add(node, 'kind', t('services.title'))
    for (const s of services) {
      add(node, 'service', s.name)
      add(node, 'service', s.id)
      add(node, 'program', s.program)
      add(node, 'port', s.port)
    }
  }
  if (containers?.containers.length) {
    const node = insert(containersPort, [0])
    add(node, 'kind', t('containers.title'))
    for (const c of containers.containers) {
      for (const value of new Set([c.service, c.name, c.image])) add(node, 'container', value)
      add(node, 'container', c.stack)
      add(node, 'state', stateOf(c, t))
      for (const { port } of c.ports) add(node, 'port', port)
    }
  }
  if (live.programs.length) {
    const node = insert('outside', [0])
    add(node, 'kind', t('running.outside'))
    for (const p of live.programs) {
      add(node, 'program', p.label)
      add(node, 'command', p.label)
      add(node, 'pid', p.pid)
      add(node, 'port', p.port)
    }
  }
  return nodes
}
