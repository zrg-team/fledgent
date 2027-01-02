import { projectHost, type AppSetup } from '../../services/host'
import { demo } from '../../services/api'
import { configure, gitAlone, useTaskExclusion } from '../tasks/location'
import { TaskChoice } from '../tasks/TaskSetup'
import { clients as every, type Client, type TaskLocation } from '@fledgent/contracts'
import { languages } from '@fledgent/i18n'
import { ArrowLeft, X } from 'lucide-react'
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import type { AppCtx } from '../../app/context'
import { Brand } from '../../components/Brand'
import { DetailsFrame } from '../../components/details/Beside'
import { useI18n } from '../../i18n/I18nProvider'
import { clientsHere } from '../../lib/here'
import { useMachine } from '../../lib/useMachine'
import { joined, samePlace } from '../apps/model'
import { Check } from './Check'
import { Details } from './Details'
import { GetClient } from './GetClient'
import { changesOf, choicesOf } from './finish'
import { Idea } from './Idea'
import { Identity } from './Identity'
import type { Only, Tab } from './List'
import { lookAgain, lookAt, shownOf, useFolders, useLone } from './looks'
import { Meet } from './Meet'
import { nothing, start, stepsOf, type Answer, type Plan, type Step } from './model'
import { Open, type Taken } from './Open'
import { Powers } from './Powers'
import { Proof } from './Proof'
import { Sky } from './Sky'
import { setups } from './store'
import { World, type Show } from './World'

/**
 * Adding a project, from its folder until all clients know the same about it. The picture in the middle
 * stays through all steps, so that people see what their answers do. Only what differs is shown, and one
 * click settles all of it.
 */
export function Setup({
  ctx,
  back,
  returnTo,
  connected,
  clientReady,
  error,
  close,
}: {
  ctx: AppCtx
  /** A project whose setup is not finished. */
  back?: string
  returnTo?: AppSetup
  connected?: boolean
  clientReady: () => void
  error: ReactNode
  close: () => void
}) {
  const { t, locale } = useI18n()
  const { machine, old, look: lookAround } = useMachine(),
    { folders, counts } = useFolders()
  // When first enabled, follow the Git checkbox until a folder is explicitly chosen.
  const [choice, setTasks] = useState<TaskLocation | undefined>({ mode: 'off' })
  const [taskError, showChoice] = useState(false)
  const tasksFor = (git?: boolean): TaskLocation => choice ?? { mode: git ? 'ignored' : 'project' }
  const [plan, set] = useState<Plan>(),
    /** What was settled with the last request. */
    [saved, keep] = useState<Plan>(),
    [made, make] = useState(back ?? ''),
    [taken, stop] = useState<Taken>(),
    [shown, open] = useState<string>(),
    [listed, list] = useState<{ tab: Tab; only: Only }>(),
    [show, setShow] = useState<Show>({ away: true }),
    [busy, wait] = useState(false),
    /** A client is installed first. Unknown until the computer was looked at. */
    [getting, get] = useState<boolean | undefined>(projectHost?.clientSetup ? true : undefined),
    [got, have] = useState<Client>()
  useEffect(() => {
    if (machine && !old) get((first) => first ?? !(machine.client || projectHost?.setupClient))
  }, [machine, old])
  const rest = useRest(),
    lone = useLone(plan?.from ?? empty)
  const { agents } = ctx.db,
    here = clientsHere({ available: machine?.clients }),
    known = plan?.from.clients.length ? plan.from.clients : here,
    // Whoever has none yet installs one later.
    clients: readonly Client[] = projectHost ? [projectHost.setupClient] : known.length ? known : every
  // Who has worked there most is signed in for sure.
  const client =
    plan?.client ?? projectHost?.setupClient ?? plan?.from.known[0] ?? machine?.client ?? clients[0]!
  const place = agents.findIndex((a) => a.id === made),
    index = place < 0 ? agents.length : place

  const change = useCallback((part: Partial<Plan>) => set((old) => old && { ...old, ...part }), [])
  const pick = useCallback(
    (id: string, answer: Answer) =>
      set((old) => old && { ...old, answers: { ...old.answers, [id]: answer } }),
    [],
  )
  /** The page goes on at once, and what was found comes in as soon as it is there. */
  async function choose(root: string) {
    stop(undefined)
    const own = agents.find((a) => samePlace(a.root, root))
    if (own) return stop({ ...own, same: true })
    const blank = { ...nothing(root), looking: true }
    set(start(blank, ''))
    try {
      const looked = await lookAt(root),
        { look } = looked,
        project = agents.find((a) => a.id === look.agent)
      set((old) => {
        if (old?.from !== blank) return old
        return look.agent ? undefined : start(shownOf(looked, t), look.name)
      })
      if (project) stop({ ...project, same: samePlace(project.root, look.root) })
    } catch (e) {
      set((old) => (old?.from === blank ? undefined : old))
      ctx.fail(e)
    }
  }
  useEffect(() => {
    const a = agents.find((x) => x.id === back),
      kept = a && setups.left(a.id)
    if (!a || !kept) return
    const { fresh, ...rest } = kept,
      blank = { ...nothing(a.root), looking: true, fresh }
    set({ ...start(blank, a.name), ...rest })
    lookAgain(a).then(
      (looked) => {
        const from = { ...shownOf(looked, t), fresh }
        set((old) => (old?.from === blank ? { ...old, from } : old))
      },
      (e) => {
        ctx.fail(e)
        close()
      },
    )
  }, [])

  // An existing folder is not known until the user chooses it. Check just that folder.
  const existing = plan && plan.git === undefined && !plan.from.looking && !back && !plan.done
  const exclusion = useTaskExclusion(
    taskError && made ? made : undefined,
    existing && choice?.mode !== 'off' ? plan.from.root : undefined,
  )
  const taskChoice = (git?: boolean) => (
    <TaskChoice
      value={tasksFor(git)}
      exclusion={
        taskError || git === undefined
          ? exclusion
          : !machine
            ? 'checking'
            : git && machine.programs.git
              ? gitAlone
              : 'noGit'
      }
      enable={() => setTasks(undefined)}
      change={setTasks}
      fail={ctx.fail}
    />
  )
  const steps = plan ? stepsOf(plan) : [],
    at = plan ? steps.indexOf(plan.step) : 0
  function go(step: Step) {
    open(undefined)
    list(undefined)
    if (step === 'folder') {
      setShow({ away: true })
      return set(undefined)
    }
    set((old) => old && { ...old, step, reached: Math.max(old.reached, stepsOf(old).indexOf(step)) })
  }

  /** Makes the project when there is none yet. */
  async function project({ from, name, icon, git }: Plan) {
    const old = agents.find((x) => x.id === made)
    const root = git === undefined ? from.root : joined(from.root, name)
    const a =
      old ??
      (await ctx.addProject({
        ...{ op: 'create', root, name, client },
        ...(icon && { icon }),
        ...(git !== undefined && { make: { git } }),
      }))
    if (!old) make(a.id)
    const tasks = tasksFor(git)
    if (!back && (tasks.mode !== 'off' || (!old && demo))) {
      try {
        await configure(a.id, tasks)
        showChoice(false)
      } catch (e) {
        // The project already exists. Let the user retry or choose a different folder here.
        showChoice(true)
        throw e
      }
    }
    return a
  }
  async function during<T>(work: () => Promise<T>) {
    wait(true)
    try {
      return await work()
    } catch (e) {
      ctx.fail(e)
      return undefined
    } finally {
      wait(false)
    }
  }
  /** Everything that was chosen is saved with one request, and then every new session has it. */
  const ready = () =>
    during(async () => {
      const now: Plan = { ...plan!, fixed: true, done: true }
      const { id, version } = await project(now)
      const choices = choicesOf(plan!, clients, languages[locale].name)
      if (!(await ctx.submit({ op: 'setUp', id, version, ...choices }))) return
      setups.forget(id)
      keep(now)
      set({ ...now, step: 'ready', reached: steps.length - 1 })
      open(undefined)
      list(undefined)
    })
  /** The user has looked at what was settled, and has changed some of it. */
  const correct = () =>
    during(async () => {
      for (const r of changesOf(saved!, plan!)) {
        const { version } = agents.find((x) => x.id === made)!
        if (!(await ctx.submit({ ...r, id: made, version }))) return
      }
      keep(plan)
      go('ready')
    })
  const next = () => {
    if (!plan) return
    if (plan.done) void correct()
    else if (plan.step === 'alone') void ready()
    else go(steps[at + 1]!)
  }
  /** The project is there from now on. The rest waits on its card. */
  const leave = () =>
    during(async () => {
      if (!plan || plan.from.looking) return close()
      const { id } = await project(plan)
      setups.keep(id, plan)
      ctx.openProject(id)
    })
  function finish(tour: boolean) {
    ctx.openProject(made)
    if (tour) setups.tour(made)
  }

  const step = plan?.step ?? 'folder',
    same = { plan: plan!, clients, change, setShow, next }
  function goBack() {
    if (!listed) return go(steps[at - 1]!)
    list(undefined)
    open(undefined)
  }
  return (
    <DetailsFrame>
      <main
        className="ob"
        data-step={step}
        data-rest={rest || undefined}
        data-details={!!(plan && shown) || undefined}
      >
        {!listed && <Sky links={show.away ? {} : (show.links ?? {})} still={rest} />}
        <header className="obTop">
          <span className="obBrand">
            {plan && (step !== 'ready' || listed) && !(back && at === 1 && !listed) ? (
              <button className="btn ghost" onClick={goBack} disabled={busy}>
                <ArrowLeft />
                <span>{t('setup.back')}</span>
              </button>
            ) : (
              <>
                <Brand />
                <b>Fledgent</b>
              </>
            )}
          </span>
          {plan && (
            <ol
              className="obTrack"
              aria-label={t('setup.steps')}
              style={{ '--at': at / (steps.length - 1) } as CSSProperties}
            >
              {steps.map((s, i) => (
                <li key={s} data-s={i < at ? 'done' : i === at ? 'now' : undefined}>
                  <button
                    aria-current={i === at ? 'step' : undefined}
                    disabled={
                      i > plan.reached || i === at || busy || !!plan.done || (!!back && s === 'folder')
                    }
                    onClick={() => go(s)}
                  >
                    <span>{t(`setup.step_${s}`)}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          {step !== 'ready' && (
            <button className="btn ghost obLeave" disabled={busy} onClick={() => void leave()}>
              <span>{plan && !plan.from.looking ? t('setup.later') : t('common.cancel')}</span>
              <X />
            </button>
          )}
        </header>
        {error}
        {taskError && taskChoice(plan?.git)}
        {plan && listed ? (
          <Check
            {...{ plan, lone, clients, busy, change, pick, open, next }}
            tab={listed.tab}
            only={listed.only}
            chosen={shown}
          />
        ) : (
          <div className="obMain">
            {step === 'folder' && !back && getting && (
              <GetClient
                returnTo={returnTo}
                connected={connected}
                offline={!returnTo && !projectHost?.clientSetup?.installed ? () => get(false) : undefined}
                windows={machine?.platform === 'windows'}
                copy={ctx.copy}
                done={(client) => {
                  if (returnTo) return clientReady()
                  have(client)
                  get(false)
                  lookAround()
                }}
                skip={projectHost ? close : () => get(false)}
              />
            )}
            {step === 'folder' && !back && !getting && (
              <Open
                got={got}
                install={() => get(true)}
                tasks={taskChoice}
                {...{ folders, counts, machine, taken, choose, openProject: ctx.openProject }}
                create={(folder, name, git) =>
                  set(start({ ...nothing(folder), fresh: true, clients: [...clients] }, name, git))
                }
                fail={ctx.fail}
              />
            )}
            <World show={show} clients={clients} index={index} icon={plan?.icon} />
            {step === 'look' && (
              <Meet
                {...same}
                lone={lone}
                rest={rest}
                look={(tab, only = 'any') => list({ tab, only })}
              />
            )}
            {step === 'basics' && <Idea {...same} projects={agents} useApp={() => ctx.go('apps')} />}
            {step === 'alone' && (
              <Powers
                {...same}
                {...{ client, busy }}
                what={
                  <>
                    {!made && <Identity {...same} {...{ index, machine, client }} />}
                    {existing && !taskError && taskChoice()}
                  </>
                }
              />
            )}
            {step === 'ready' && (
              <Proof
                {...same}
                {...{ rest, finish }}
                settled={
                  agents.find((a) => a.id === made)?.events.find((e) => e.kind === 'setUp')?.detail
                }
                look={() => list({ tab: 'all', only: 'guess' })}
              />
            )}
          </div>
        )}
      </main>
      {plan && shown && (
        <Details {...{ plan, lone, clients, pick }} of={shown} close={() => open(undefined)} />
      )}
    </DetailsFrame>
  )
}
const empty = nothing('')

/** Nobody has touched anything for a while, so what moves by itself can stop. */
function useRest(after = 20000) {
  const [rest, set] = useState(false)
  useEffect(() => {
    let timer = 0
    const wake = () => {
      clearTimeout(timer)
      set(false)
      timer = window.setTimeout(() => set(true), after)
    }
    const kinds = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const
    for (const k of kinds) window.addEventListener(k, wake, { passive: true })
    wake()
    return () => {
      clearTimeout(timer)
      for (const k of kinds) window.removeEventListener(k, wake)
    }
  }, [])
  return rest
}
