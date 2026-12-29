import { type Client, clients } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { gridFor } from '../../lib/screen'
import { demo, terminal } from '../../services/api'
import { stateOf } from '../terminals/ChooseClient'

/** Lasts while the app is open, so that the page comes back the way it was left. */
const kept = {
  open: new Set<string>(),
  /** The session that was in view last, for each agent. It stays in view when it ends. */
  seen: new Map<string, string>(),
  /** What the user wrote and did not send yet. */
  drafts: new Map<string, string>(),
  width: undefined as number | undefined,
}

/** The header of the terminal, the requests below it, and its border and padding. */
const above = 54,
  below = 45,
  around = 18

/** The terminal gets the size of its place, so its client draws the first page only once. */
function roomIn(place: HTMLElement | null) {
  if (!place?.clientHeight) return
  return gridFor(place, place.clientWidth - around, place.clientHeight - above - below - around)
}
const nextFrame = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))

/** Sessions with protected keys need the passcode. This one goes through Freehand in any case. */
const isLocked = ({ db, a }: Ctx) =>
  !demo && !db.vault?.unlocked && !!a.freehand?.routes?.some((r) => r.locked && r.enabled)

/** The session that improves what an agent has, beside the overview of that agent. */
export function useOptimize(ctx: Ctx) {
  const { a, terminals } = ctx
  const [open, setOpen] = useState(kept.open.has(a.id)),
    [width, setWidth] = useState(kept.width),
    [picked, pick] = useState<Client>(),
    [seen, setSeen] = useState(kept.seen.get(a.id)),
    [draft, setDraft] = useState(kept.drafts.get(a.id) ?? ''),
    [starting, setStarting] = useState(false),
    [problem, setProblem] = useState<Text>('')
  const lock = useRef(false),
    place = useRef<HTMLDivElement>(null)
  const own = terminals.list.filter((x) => x.agent === a.id && x.optimize)
  // Those that run come first in the list, and of the ended ones the last.
  const running = own.find((x) => !x.ended)
  const client =
    picked ??
    running?.client ??
    [a.client, ...clients].find((c) => stateOf(a, c) === 'ready') ??
    a.client
  const mine = own.filter((x) => x.client === client)
  const alive = mine.find((x) => !x.ended)
  const session = alive ?? mine.find((x) => x.id === seen),
    state = stateOf(a, client),
    locked = isLocked(ctx)
  const { watch } = terminals
  const watched = open ? session?.id : undefined
  useEffect(() => {
    watch(watched)
    return () => watch(undefined)
  }, [watch, watched])

  const see = useCallback(
    (id: string | undefined) => {
      if (id) kept.seen.set(a.id, id)
      else kept.seen.delete(a.id)
      setSeen(id)
    },
    [a.id],
  )
  const inView = open ? alive?.id : undefined
  useEffect(() => {
    if (inView) see(inView)
  }, [see, inView])
  const write = useCallback(
    (text: string) => {
      kept.drafts.set(a.id, text)
      setDraft(text)
    },
    [a.id],
  )
  const show = useCallback(
    (next: boolean) => {
      if (next) kept.open.add(a.id)
      else kept.open.delete(a.id)
      setOpen(next)
    },
    [a.id],
  )
  async function start(task: string) {
    if (lock.current || !task.trim()) return
    lock.current = true
    setStarting(true)
    setProblem('')
    try {
      // The client reads the profile when it starts.
      if (a.profiles[client].state !== 'ready' && !(await ctx.send({ op: 'install', client }))) return
      await nextFrame()
      const next = await terminal.start({
        agent: a.id,
        client,
        optimize: true,
        task: task.trim(),
        size: roomIn(place.current),
      })
      await terminals.refresh()
      terminals.choose(next)
      see(next)
      if (task === draft) write('')
    } catch (e) {
      setProblem(toText(e))
    } finally {
      lock.current = false
      setStarting(false)
    }
  }
  return {
    open,
    width,
    setWidth: (next: number) => setWidth((kept.width = next)),
    client,
    choose(c: Client) {
      setProblem('')
      pick(c)
    },
    session,
    /** The last one that ended, while the requests are in its place. */
    before: session ? undefined : mine[0],
    back: () => see(mine[0]?.id),
    draft,
    write,
    /** One is at work, also while the panel is closed. */
    running,
    state,
    locked,
    starting,
    problem,
    place,
    start,
    show,
    /** Puts the requests in the place of a session that has ended. Nothing starts by itself. */
    fresh: () => see(undefined),
    /** The button on the page: back to the session that runs, or else to the requests. */
    begin() {
      if (!running) see(undefined)
      show(true)
    },
  }
}
export type Optimize = ReturnType<typeof useOptimize>
