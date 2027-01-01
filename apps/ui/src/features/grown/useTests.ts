import { callsPerTest, maxSkills, type Evaluation, type LiveQuestion } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { running, sessionTest, usualSteps } from '../../lib/evaluation'
import { clientsHere, preferred } from '../../lib/here'
import { oldRoom } from '../../lib/skillRoom'
import { useSteady } from '../../lib/useSteady'
import { terminal } from '../../services/api'
import type { Way } from './ways'

/** Until the page with the terminal is open, nobody sees its lines. It then gets another size. */
const size = { cols: 100, rows: 24 }
/** A run begins a moment before or after the test that it belongs to. */
const around = 1500

/** The tests that run now, from both kinds of sources together. */
function runOf({ a }: Ctx) {
  const { queue } = a.documents ?? {},
    { sessions, documents } = a.evaluation ?? {}
  const runs = [sessionTest(a), running(a, 'documents')].filter((r) => !!r),
    client = runs[0]?.client ?? queue?.client
  if (!client) return undefined
  // One that has ended while the other goes on still counts.
  const since = Math.min(...runs.map((r) => r.since)),
    ended = (r?: Evaluation) => (r?.ended && r.ended > since ? r.items : [])
  const items = [...runs.flatMap((r) => r.items), ...ended(sessions), ...ended(documents)]
  const count = (...states: string[]) => items.filter((i) => states.includes(i.state)).length
  return {
    client,
    /** Skills that it works on, and all of this run. Right after the start nobody knows them. */
    now: count('testing'),
    total: Math.max(items.length, queue?.names.length ?? 0),
    done: items.length - count('testing', 'waiting'),
    /** The user has started it, so the user can stop it here. */
    byHand: !!queue || runs.some((r) => !r.auto),
  }
}

/** What the user can do with skills that are on their way, and what it takes from the plan. */
export function useTests(ctx: Ctx) {
  const { t, locale } = useI18n()
  const { a, send, choose, refresh, terminals } = ctx
  const ready = clientsHere(a),
    client = preferred(ready, ctx.client)
  /** Places for new skills that are left. */
  const free = maxSkills - (a.policy.skills?.length ?? 0)
  const fits = (list: Way[]) =>
    (free > 0 || list.some((w) => w.grown)) && list.filter((w) => !w.grown).length <= oldRoom(a)
  const drafts = (list: Way[]) => list.filter((w) => !w.trial).map((w) => w.key)
  const decide = (w: Way, accept: boolean) =>
    void send(w.trial ? { op: 'resolve', accept } : { op: 'documentDraft', names: [w.key], accept })
  /** How many short questions it takes. A test from sessions finds that out on the way. */
  function price(list: Way[]) {
    const count = list.reduce((n, w) => n + (w.trial ? usualSteps : callsPerTest), 0)
    return t(list.some((w) => w.trial) ? 'way.about' : 'way.questions', { count })
  }
  /** Opens what a client was asked about a skill, and its answers. Only the last runs are kept. */
  function read(w: Way) {
    const about = (q: LiveQuestion) => !!q.about && [w.label, w.grown?.kit?.name].includes(q.about)
    const runs = terminals.list.filter((x) => x.agent === a.id).flatMap((x) => x.run ?? []),
      run = runs.findLast((r) => r.asked.some(about))
    return run && (() => ctx.openTerminal(run.id, run.asked.findLast(about)?.id))
  }
  return useSteady({
    /** The clients that can be started on this computer. */
    ready,
    client,
    choose,
    run: runOf(ctx),
    free,
    fits,
    can: (list: Way[]) => !!client && fits(list),
    price,
    /** What a click on its button takes and does. */
    hint: (w: Way) =>
      client ? t('way.testTip', { questions: price([w]), client: names[client] }) : undefined,
    async start(list: Way[]) {
      if (!client) return
      const own = drafts(list)
      // The first one only opens a terminal, so the version for the second one still fits.
      if (own.length < list.length && !(await send({ op: 'drive', client, locale, size }))) return
      if (own.length) await send({ op: 'testDrafts', names: own, client })
    },
    stop() {
      const { terminal: run } = a
      if (run && !run.ended) terminal.stop(run.id).then(refresh, refresh)
      if (a.documents?.queue || running(a, 'documents')?.auto === false) void send({ op: 'stopTests' })
    },
    read,
    /** The same for a test that runs now. The list may not have its run yet. */
    async watch(w: Way) {
      const [op, page, now] = w.file
        ? (['testDrafts', 'documents', running(a, 'documents')] as const)
        : (['drive', 'studio', sessionTest(a)] as const)
      const run = await terminals.runOf(op, (now?.since ?? 0) - around, a.id)
      if (run) (read(w) ?? (() => ctx.openTerminal(run)))()
      else ctx.go(page)
    },
    add: (w: Way) => decide(w, true),
    dismiss: (w: Way) => decide(w, false),
    /** Writes the draft from sessions again, for the project as it is now. */
    async renew() {
      if (await send({ op: 'resolve', accept: false })) await send({ op: 'quickLearn' })
    },
    /** What can be tested, and by whom, depends on these. */
    of: [a, terminals.list, locale] as const,
  })
}
export type Tests = ReturnType<typeof useTests>
