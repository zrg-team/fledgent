import type { TeamSessions } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { useLocal } from '../../lib/useLocal'
import { useShared } from '../../lib/useSteady'
import { want } from '../../lib/wanted'
import { storage } from '../../services/api'
import { openSession } from '../search/open'
import { goesOn, sessionsOf, type MemberSession, type Sessions } from './sessions'

/** What was read of each project, so that its page is complete at once the next time. */
const known = new Map<string, { all: TeamSessions; listed: string }>()
const nothing: TeamSessions = {}
/** Cards and panels show fewer. Some of these can have the same title. */
const each = 8

/**
 * The first sessions of each member of the open project and their number, also of those that are only
 * on the disk. `team` says whether it has members. Without them there is nothing to ask for.
 */
export function useSessions({ a, terminals, outside }: Ctx, team: boolean) {
  const [, changed] = useState(0),
    [problem, fail] = useState<Text>('')
  // One that is taken out of the list is only on the disk after that.
  const listed = terminals.list
    .flatMap((x) => (x.member && x.agent === a.id ? [[x.id, x.resume, !!x.ended].join()] : []))
    .join(' ')
  const now = useRef(listed)
  now.current = listed
  const read = useCallback(() => {
    let gone = false
    const listed = now.current
    void storage
      .team(a.id, each)
      .then((all) => {
        if (gone) return
        known.set(a.id, { all, listed })
        changed((n) => n + 1)
        fail('')
      })
      .catch((e: unknown) => {
        if (!gone) fail(toText(e))
      })
    return () => {
      gone = true
    }
  }, [a.id])
  useEffect(() => (team ? read() : undefined), [read, listed, team])
  const last = known.get(a.id)
  const stored = useLocal(last?.all)
  const latest = useShared(
    useMemo(
      () => sessionsOf(a.id, terminals.list, outside.list, stored ?? nothing),
      [a.id, terminals.list, outside.list, stored],
    ),
  )
  // A session whose terminal is closed stays where it is until the disk has told of it.
  const shown = useRef<{ id: string; of: Sessions }>(undefined)
  if (last?.listed === listed || problem || shown.current?.id !== a.id)
    shown.current = { id: a.id, of: latest }
  return { of: shown.current.of, problem, read: read as () => void }
}

/**
 * Shows a session of a member in Sessions, or with `all` the list of all of them beside it. What is
 * over also opens among them, because the list of the whole project can have hundreds that are newer.
 */
export function openMemberSession(ctx: Ctx, member: string, s: MemberSession, all = false) {
  if (all || !goesOn(s)) want('member', { id: member, list: all })
  if (s.terminal) ctx.openTerminal(s.terminal)
  else if (s.stored) openSession({ ctx }, s.stored)
}
