import type { AgentTerminal, ElsewhereSession, StoredSession } from '@fledgent/contracts'
import { nameOf, titleOf } from '../terminals/model'
import type { Run } from './model'

export const runOf = (x: AgentTerminal): Run => ({
  id: x.id,
  key: x.resume,
  client: x.client,
  title: nameOf(x),
  at: x.since,
})
export const previous = (s: StoredSession): Run => ({
  id: s.client + ':' + s.key,
  key: s.key,
  client: s.client,
  title: s.title || s.prompt || s.key,
  at: s.used,
})
export const external = (x: ElsewhereSession): Run => ({
  id: x.client + ':' + x.key,
  key: x.key,
  client: x.client,
  title: titleOf(x),
  at: x.since,
})
