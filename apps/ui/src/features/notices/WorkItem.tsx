import { maxRounds, type View } from '@fledgent/contracts'
import { ChevronDown, Monitor } from 'lucide-react'
import { useId } from 'react'
import { AgentAvatar } from '../agents/AgentAvatars'
import { useI18n } from '../../i18n/I18nProvider'
import { elapsed } from '../../lib/elapsed'
import { useSecond } from '../../lib/useSecond'
import { appName } from '../apps/model'
import { pageOf, percent, titleOf, type Work } from './model'

/** Where it leads: to its page, and to what it asks a client right now. */
type Ways = { follow: () => void; openRun?: () => void }

/** One task: its project, how far it is, and on a click what it does just now. */
export function WorkItem({
  work: w,
  agents,
  open,
  toggle,
  ...ways
}: Ways & {
  work: Work
  agents: View[]
  open: boolean
  toggle: () => void
}) {
  const { t } = useI18n()
  const agent = agents.find((a) => a.id === w.id)
  const done = percent(w),
    title = titleOf(w.op)(t),
    details = useId()
  return (
    <li className="noticeWork">
      <button aria-expanded={open} aria-controls={open ? details : undefined} onClick={toggle}>
        {agent ? (
          <AgentAvatar id={agent.id} />
        ) : (
          <i className="avatar">
            <Monitor />
          </i>
        )}
        <span>
          <b className="cut">{agent?.name ?? t('notices.computer')}</b>
          <small>{title}</small>
        </span>
        {done !== undefined && <strong>{done}%</strong>}
        <ChevronDown />
      </button>
      <div
        className={'workBar ' + (done === undefined ? 'open' : '')}
        role="progressbar"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={done}
      >
        <i style={done === undefined ? undefined : { width: done + '%' }} />
      </div>
      {open && <Details id={details} work={w} {...ways} />}
    </li>
  )
}

function Details({ id, work: w, follow, openRun }: Ways & { id: string; work: Work }) {
  const { t, fmt } = useI18n()
  const now = useSecond()
  const documents = w.op === 'readDocuments' && w.phase !== 'engine'
  const facts: [string, string][] = []
  const files = w.op === 'storageChange' || w.op === 'storageClean'
  if (w.total && !files) facts.push([t('notices.found'), fmt.number(w.sessions)])
  if (w.of) facts.push([t('notices.files'), `${fmt.number(w.files)} / ${fmt.number(w.of)}`])
  if (documents && w.of) facts.push([t('notices.lines'), fmt.number(w.lines ?? 0)])
  if (w.total && !files) facts.push([t('notices.read'), fmt.bytes(w.bytes)])
  function step() {
    const { step = 0, steps = 0, round, agent } = w
    /** The one that waits for its answer. Those before it have theirs. */
    const now = Math.min(step + 1, steps)
    if (round) return t('notices.round', { round, rounds: maxRounds, step: now, steps })
    if (steps < 2) return
    if (w.phase === 'testing' && !agent) return t('tidy.step', { step: now, steps })
    if (!agent) return
    if (w.phase === 'setup') return t('notices.part', { step, steps, name: appName(agent, t) })
    if (w.phase === 'testing') return t('notices.call', { step: now, steps, name: agent })
    return t('notices.agent', { step, steps, name: agent })
  }
  return (
    <div className="noticeDetails" id={id}>
      <p>
        {step() ??
          t(
            files
              ? 'notices.phase_storage'
              : documents
                ? 'notices.phase_documents'
                : `notices.phase_${w.phase}`,
          )}
      </p>
      {facts.length > 0 && (
        <dl>
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <small>
        {t('notices.time', { time: elapsed(t, now - w.since) })}
        {' · '}
        {t(w.auto ? 'notices.background' : 'notices.free')}
      </small>
      <div>
        {openRun && (
          <button className="btn" onClick={openRun}>
            {t('terminals.openRun')}
          </button>
        )}
        {pageOf(w.op, w.id) && (
          <button className="btn" onClick={follow}>
            {t(w.id ? 'notices.open' : 'notices.details')}
          </button>
        )}
      </div>
    </div>
  )
}
