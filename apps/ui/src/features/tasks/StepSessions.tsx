import { useRef, useState } from 'react'
import { clients } from '@fledgent/contracts'
import { Check, ChevronDown, Link2, Link2Off, ListChecks } from 'lucide-react'
import { Logo } from '../../components/Logo'
import { Popover } from '../../components/Popover'
import { plainLine } from '../../components/writing/markdown'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import type { Actions, Change } from './Editor'
import { linkStep, resolve, stepSession, type Run, type Task } from './model'
import { openSource, type Work } from './work'

// Prefer the run already on screen, then the newest run for each session.
export function sessionRuns(t: Task, selected?: Run) {
  const runs = new Map<string, Run>()
  if (selected) runs.set(stepSession(selected), selected)
  for (const r of t.runs) {
    const key = stepSession(r)
    if (!runs.has(key)) runs.set(key, r)
  }
  return runs
}

type Props = {
  w: Work
  t: Task
  change: Change
  runs: Map<string, Run>
}

function SessionIcon({ run }: { run: Run }) {
  return (
    <span className="clientLogo">
      <Logo index={clients.indexOf(run.client)} />
    </span>
  )
}

function SessionName({ w, run }: { w: Work; run: Run }) {
  const title = resolve(w.sources, run)?.title || run.title
  const id = run.key || run.id
  return (
    <>
      <SessionIcon run={run} />
      <span className="ftSessionName" title={title + ' · ' + id}>
        <b className="cut">{title}</b>
        <small>
          {names[run.client]} · {id.slice(0, 10)}
        </small>
      </span>
    </>
  )
}

function SessionChoices({
  w,
  runs,
  linked,
  choose,
}: Pick<Props, 'w' | 'runs'> & { linked?: string; choose: (r?: Run) => void }) {
  const { t: tr } = useI18n()
  const [search, set] = useState('')
  const q = search.toLowerCase().trim()
  const matches = (r: Run) =>
    !q ||
    [r.title, resolve(w.sources, r)?.title, names[r.client], r.key, r.id]
      .join(' ')
      .toLowerCase()
      .includes(q)
  const here = [...runs.values()].filter(matches)
  const others = new Map<string, Run>()
  for (const r of w.sources) {
    const id = stepSession(r)
    if (!runs.has(id) && !others.has(id) && matches(r)) others.set(id, r)
    if (others.size > 100) break
  }
  function option(r: Run) {
    const id = stepSession(r)
    return (
      <button key={id} aria-pressed={linked === id} onClick={() => choose(r)}>
        <SessionName w={w} run={r} />
        {linked === id && <Check />}
      </button>
    )
  }
  return (
    <>
      <input
        autoFocus
        type="search"
        aria-label={tr('tasks.searchSessions')}
        placeholder={tr('tasks.searchSessions')}
        value={search}
        onChange={(e) => set(e.target.value)}
      />
      {linked && (
        <button onClick={() => choose()}>
          <Link2Off />
          {tr('tasks.unlinkSession')}
        </button>
      )}
      {!!here.length && <small>{tr('tasks.taskSessions')}</small>}
      {here.map(option)}
      {!!others.size && <small>{tr('tasks.otherSessions')}</small>}
      {[...others.values()].slice(0, 100).map(option)}
      {others.size > 100 && <small>{tr('tasks.showingSessionsSearchToNarrow')}</small>}
      {!here.length && !others.size && <small>{tr('tasks.noSessionsFound')}</small>}
      {w.historyError && <small>{tr('tasks.earlierSessionsCouldNotBe')}</small>}
    </>
  )
}

export function StepSession({
  w,
  t,
  change,
  runs,
  index,
  actions,
  selected,
}: Props & { index: number; actions?: Actions; selected?: Run }) {
  const { t: tr } = useI18n()
  const at = useRef<HTMLButtonElement>(null)
  const [open, set] = useState(false)
  const linked = t.checks[index].session
  const run = linked && runs.get(linked)
  // Removing a task run doesn't delete a separately linked checklist item.
  const source = run
    ? resolve(w.sources, run)
    : linked
      ? w.sources.find((s) => stepSession(s) === linked)
      : undefined
  const session = run || source
  const title = source?.title || session?.title || tr('tasks.sourceSessionUnavailable')
  const label = linked ? tr('tasks.changeSession') : tr('tasks.linkSession')
  return (
    <span className="ftStepLink" data-current={!!run && selected === run}>
      {linked && (
        <button
          className="ftStepTarget"
          data-tip={title}
          aria-label={(session && actions ? tr('tasks.openSession') : label) + ' · ' + title}
          onClick={() => {
            if (!actions || !session) set(!open)
            else if (run) actions.manage(t, run)
            else openSource(w.ctx, source)
          }}
        >
          {session && <SessionIcon run={session} />}
          <span className="cut">{title}</span>
        </button>
      )}
      <button
        ref={at}
        aria-label={label + ' · ' + tr('tasks.checklistStep') + ' ' + (index + 1)}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-tip={label}
        onClick={() => set(!open)}
      >
        {linked ? <ChevronDown /> : <Link2 />}
      </button>
      {open && (
        <Popover
          at={at}
          align="right"
          name="ftTagPop ftStepPicker"
          label={label}
          close={() => set(false)}
        >
          <SessionChoices
            w={w}
            runs={runs}
            linked={linked}
            choose={(r) => {
              set(false)
              if (!r || !run || stepSession(r) !== linked) change(linkStep(t, index, r))
            }}
          />
        </Popover>
      )}
    </span>
  )
}

export function LinkSteps({ w, t, change, runs, selected }: Props & { selected: Run }) {
  const { t: tr } = useI18n()
  const at = useRef<HTMLButtonElement>(null)
  const [open, set] = useState(false)
  const id = stepSession(selected)
  return (
    <>
      <button
        ref={at}
        className="ftText"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => set(!open)}
      >
        <ListChecks /> {tr('tasks.linkSteps')}
      </button>
      {open && (
        <Popover
          at={at}
          align="right"
          name="ftTagPop ftStepPicker"
          label={tr('tasks.linkSteps')}
          close={() => set(false)}
        >
          <div className="ftStepHeading">
            <SessionName w={w} run={selected} />
          </div>
          <small>{tr('tasks.chooseSteps')}</small>
          {t.checks.map((c, i) => {
            const checked = c.session === id
            const other = c.session && !checked && runs.get(c.session)
            return (
              <button
                key={i}
                role="checkbox"
                aria-checked={checked}
                onClick={() => change(linkStep(t, i, checked ? undefined : selected))}
              >
                <span className="ftStepTick">{checked && <Check />}</span>
                <span className="ftSessionName">
                  {plainLine(c.text)}
                  {other && (
                    <small>
                      {tr('tasks.moveFromSession')} {resolve(w.sources, other)?.title || other.title}
                    </small>
                  )}
                </span>
              </button>
            )
          })}
        </Popover>
      )}
    </>
  )
}
