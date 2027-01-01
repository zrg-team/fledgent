import {
  TeamMember,
  TeamSuggestion,
  type TeamDraft,
  type TeamLook,
  type TeamQuestion,
  type View,
} from '@fledgent/contracts'
import type { Locale } from '@fledgent/i18n'
import { clientsHere } from '../../lib/here'
import { dyes, expressions, PARTS } from './art'
import { catalogFor, lessons, roles } from './catalog'
import { projectServers, projectSkills } from './kitItem'
import { available, lesson, make, valid } from './model'

export type Draft = { member: TeamMember; notes: string[] }

const wardrobe: TeamDraft['choices']['look'] = {
  ...Object.fromEntries(Object.entries(PARTS).map(([slot, parts]) => [slot, Object.keys(parts)])),
  eyes: Object.keys(expressions),
  colors: dyes,
}

/** Only send editable fields of the chosen profile, without installation tokens or existing notes. */
export function draftContext(a: View, draft?: Draft, editing?: TeamDraft['editing']): TeamDraft {
  const choices = {
    clients: clientsHere(a, [draft?.member.client]),
    roles: roles.map((r) => r.role),
    look: wardrobe,
    lessons: Object.keys(lessons),
    skills: [...projectSkills(a).keys()],
    servers: [...projectServers(a).values()].map((r) => ({
      name: r.name,
      tools: r.tools?.map((tool) => tool.name) ?? [],
    })),
  }
  if (!draft) return { choices }
  const { name, title, role, client, prompt, always, look, skills, servers, memory } = draft.member
  const { shape, ...clothes } = look
  const { packages, ...procedures } = skills
  const { keys, ...access } = servers
  return {
    choices,
    editing,
    current: {
      name,
      title,
      role,
      client: client ?? null,
      prompt,
      always,
      look: clothes,
      skills: procedures,
      servers: access,
      memory: { project: memory.project, notes: draft.notes },
    },
  }
}

/** Start a separate proposal from the live member, never from their old setup conversation. */
export function editContext(a: View, member: TeamMember, revision: number): TeamDraft {
  return draftContext(a, { member, notes: [] }, { member: member.id, revision })
}

/** Keep the character inherited. A two-handed item cannot coexist with another item. */
function dress(before: TeamLook, change: TeamSuggestion['look'] = {}) {
  for (const [slot, value] of Object.entries(change)) {
    if (slot === 'main' || slot === 'top' || slot === 'detail') continue
    if (slot !== 'eyes' && value === 'none') continue
    if (!wardrobe[slot].includes(value)) return
  }
  const look = { ...before, ...change }
  for (const hand of ['left', 'right'] as const) {
    if (!change[hand] || change[hand] === 'none') continue
    const other = hand === 'left' ? 'right' : 'left'
    if (change[hand] === 'laptop' || look[other] === 'laptop') delete look[other]
  }
  return look
}

function selection(
  before: TeamMember['skills' | 'servers'],
  change: TeamSuggestion['skills' | 'servers'],
) {
  const off = new Set(change?.off ?? before.off)
  const own = new Set(change?.own ?? before.own)
  for (const name of change?.own ?? []) off.delete(name)
  for (const name of change?.off ?? []) own.delete(name)
  return {
    project: change?.project ?? before.project,
    own: [...own],
    off: [...off],
  }
}

function skillsFor(a: View, before: TeamMember['skills'], change: TeamSuggestion['skills']) {
  if (!change) return before
  const next = selection(before, change)
  for (const id of Object.keys(before.packages ?? {})) {
    if (!next.own.includes(id)) next.own.push(id)
    if (next.off.includes(id) || Object.hasOwn(change.texts ?? {}, id)) return
  }
  const project = projectSkills(a)
  const texts = new Map<string, string>()
  for (const [id, body] of Object.entries(change?.texts ?? {})) {
    if (
      !next.own.includes(id) ||
      !/^[a-zA-Z][a-zA-Z0-9_-]{0,99}$/.test(id) ||
      !body.trim() ||
      body.includes('\0')
    )
      return
    texts.set(id, body.trim())
  }
  for (const id of next.own) {
    if (texts.has(id) || Object.hasOwn(before.packages ?? {}, id)) continue
    if (Object.hasOwn(before.texts, id)) texts.set(id, before.texts[id])
    else if (Object.hasOwn(lessons, id)) texts.set(id, lesson(id))
    else if (!project.has(id)) return
  }
  if (next.off.some((id) => !project.has(id) && !Object.hasOwn(lessons, id))) return
  return { ...before, ...next, texts: Object.fromEntries(texts) }
}

function serversFor(a: View, before: TeamMember['servers'], change: TeamSuggestion['servers']) {
  if (!change) return before
  const next = selection(before, change)
  for (const name of Object.keys(before.keys ?? {})) {
    if (!next.own.includes(name)) next.own.push(name)
    if (next.off.includes(name) || change.rights?.[name] || change.tools?.[name]) return
  }
  const enabled = projectServers(a)
  const rights = { ...before.rights, ...change?.rights }
  const tools = { ...before.tools }
  for (const [server, updates] of Object.entries(change?.tools ?? {})) {
    const known = enabled.get(server)?.tools ?? []
    const locks = new Map(Object.entries(tools[server] ?? {}))
    for (const [tool, allowed] of Object.entries(updates)) {
      if (!known.some((t) => t.name === tool)) return
      if (allowed) locks.delete(tool)
      else locks.set(tool, false)
    }
    tools[server] = Object.fromEntries(locks)
  }
  const names = [...next.own, ...next.off, ...Object.keys(rights), ...Object.keys(tools)]
  if (names.some((name) => !enabled.has(name) && !Object.hasOwn(before.keys ?? {}, name))) return
  return { ...before, ...next, right: change.right ?? before.right, rights, tools }
}

/** Validate the entire change before showing it. Invalid responses leave the last preview untouched. */
export function propose(
  change: unknown,
  previous: Draft | undefined,
  a: View,
  members: TeamMember[],
  locale: Locale,
): Draft | undefined {
  const result = TeamSuggestion.safeParse(change)
  if (!result.success) return
  const patch = result.data
  if (!Object.keys(patch).length) return previous
  const role = catalogFor(locale).roles.find((r) => r.role === patch.role)
  if (patch.role && !role && patch.role !== 'blank') return
  const before = previous?.member ?? make(role, members, a)
  const template = patch.role && patch.role !== before.role ? make(role, members, a) : before
  // A new preview should not roll another outfit on each session refresh.
  const look = dress(previous?.member.look ?? role?.look ?? {}, patch.look)
  const skills = skillsFor(a, before.skills, patch.skills)
  const servers = serversFor(a, before.servers, patch.servers)
  if (!look || !skills || !servers) return
  const name = patch.name ?? before.name
  if (/[\x00-\x1f\x7f]/.test(name)) return
  const next = TeamMember.safeParse({
    ...before,
    name: valid(name, members) ? name : available(name, members),
    role: template.role,
    base: template.base,
    defaults: template.defaults,
    title: patch.title ?? template.title,
    client: patch.client === undefined ? before.client : (patch.client ?? undefined),
    prompt: patch.prompt ?? before.prompt,
    always: patch.always ?? before.always,
    memory: { project: patch.memory?.project ?? before.memory.project },
    look,
    skills,
    servers,
  })
  if (!next.success) return
  return {
    member: next.data,
    notes: patch.memory?.notes ?? previous?.notes ?? [],
  }
}

/** Reattach installation tokens locally, except for items removed in the preview. */
function retained(tokens: Record<string, string> | undefined, names: string[]) {
  if (!tokens) return
  return Object.fromEntries(Object.entries(tokens).filter(([name]) => names.includes(name)))
}

/** Each turn starts from the reviewed profile, including manual edits. A closed
 * window can recover it without replaying the conversation or any tool calls. */
export function previewOf(round: TeamQuestion, a: View, members: TeamMember[], locale: Locale) {
  const target = round.editing && members.find((m) => m.id === round.editing?.member)
  if (round.editing && !target) return { problem: true }
  const id = target?.id ?? 'm-' + (round.parent ?? round.id).slice(2)
  const initial = round.initial
  let before: Draft | undefined
  if (initial) {
    const { memory, client, ...rest } = initial
    const role = catalogFor(locale).roles.find((r) => r.role === initial.role)
    before = {
      member: {
        ...(target && target.role === initial.role ? target : make(role, members, a)),
        ...rest,
        look: { ...initial.look, shape: target?.look.shape },
        skills: {
          ...initial.skills,
          packages: retained(target?.skills.packages, initial.skills.own),
        },
        servers: { ...initial.servers, keys: retained(target?.servers.keys, initial.servers.own) },
        id,
        client: client ?? undefined,
        memory: { project: memory.project },
      },
      notes: memory.notes,
    }
  }
  const answer = round.answers[0]
  const patch = answer?.suggestion
  if (!patch || !['working', 'sending', 'done'].includes(answer.state)) return { draft: before }
  const draft = propose(
    patch,
    before,
    a,
    members.filter((m) => m.id !== id),
    locale,
  )
  if (!draft) return { draft: before, problem: true }
  return { draft: { ...draft, member: { ...draft.member, id } } }
}
