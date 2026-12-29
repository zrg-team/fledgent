import type { Note, View } from '@fledgent/contracts'
import { docFile } from '../lib/skills'
import { folderOf } from './documents'
import { beginDrafts } from './evaluation'

const note = (a: View, kind: string, detail: string) =>
  a.events.unshift({ at: Date.now(), rev: a.rev, kind, detail })

/** Turns learning without questions on or off for a sample agent. */
export function allowSample(a: View, want: { sessions?: boolean; documents?: boolean }) {
  a.grow = { ...a.grow, ...want }
  a.awake = true
  if (want.sessions !== undefined) {
    a.settings = { ...a.settings, enabled: want.sessions }
    a.running = want.sessions
  }
}
/** Conventions go into the profile without a question, unless they go against one of the user. */
export function growRules(a: View) {
  const alone = (n: Note) => a.grow?.[n.source === 'resource' ? 'documents' : 'sessions']
  const found = a.pending.filter((n) => alone(n) && !a.against?.[n.id])
  if (!found.length) return
  a.rev++
  a.pending = a.pending.filter((n) => !found.includes(n))
  a.policy.rules = [...a.policy.rules, ...found.map((n) => ({ ...n, auto: true, since: Date.now() }))]
  note(a, 'growRules', `+${found.length} ~0 -0`)
}
/** Takes away what came from removed documents, and tests what is new. */
export function growDocuments(a: View, removed: string[] = []) {
  const d = a.documents
  if (!d) return
  const skills = a.policy.skills ?? []
  const gone = skills.filter((s) => s.auto && removed.some((p) => folderOf(p, docFile(s))))
  if (gone.length) {
    a.rev++
    a.policy.skills = skills.filter((s) => !gone.includes(s))
    note(a, 'growDocuments', `+0 ~0 -${gone.length}`)
  }
  for (const s of a.policy.skills ?? [])
    if (s.origin === 'resource' && d.sources.some((p) => folderOf(p.path, docFile(s)))) s.auto = true
  if (d.last) d.last.removed = gone.length
  const fresh = d.drafts.filter((s) => !s.test).map((s) => s.name)
  beginDrafts(a, fresh, a.client, true)
}
