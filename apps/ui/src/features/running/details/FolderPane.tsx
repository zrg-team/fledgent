import { clients, type LiveProgram, type LiveTree } from '@fledgent/contracts'
import { GitBranch } from 'lucide-react'
import { CopyLine } from '../../../components/CopyLine'
import { Logo } from '../../../components/Logo'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import type { DetailsProps } from '../Details'
import { Elapsed } from '../Elapsed'
import { acrossTrees } from '../groups'
import { loadOfAll } from '../containers'
import { titleOf } from '../model'
import { useActs } from '../acts'
import { loadOf, outsideOf, sumOf, wholeOf } from '../resources'
import { SiteLink } from '../SiteLink'
import { StopButton } from '../StopButton'
import { Figures, LeadRow, Part, UseHead } from './parts'

/** The project folder or one of its worktrees: who works there, and what all of it takes together. */
export function FolderPane({
  ctx,
  live,
  sessions,
  containers,
  source,
  open,
  tree,
}: DetailsProps & { tree?: LiveTree }) {
  const { t, fmt } = useI18n()
  const here = sessions.filter((s) => !s.ended && (!tree || s.tree === tree.id))
  const linked = tree ? [...acrossTrees(sessions)].filter((x) => x.tree === tree.id) : []
  const all = tree ? sumOf(here.flatMap((s) => s.processes)) : wholeOf(live, sessions, containers)
  const boxes = loadOfAll(containers)
  const place = source?.places.find((p) => p.id === (tree?.id ?? ''))
  const outside = live.programs
  const counts = new Map<string, number>()
  if (!tree) for (const s of here) if (s.tree) counts.set(s.tree, (counts.get(s.tree) ?? 0) + 1)
  return (
    <>
      <div className="eyeline">{t(tree ? 'running.worktree' : 'running.folder')}</div>
      <h2>{tree?.branch ?? tree?.id ?? ctx.a.root.split(/[\\/]/).filter(Boolean).at(-1)}</h2>
      <CopyLine text={tree?.path ?? ctx.a.root} copy={ctx.copy} />
      {place && (
        <Part name={t('source.title')}>
          <ul className="rowList">
            <LeadRow
              icon={GitBranch}
              name={place.branch ?? t('source.detached')}
              about={place.changed ? t('source.changes', { count: place.changed }) : t('source.clean')}
              act={() => open({ pane: 'source', tree: place.id })}
            />
          </ul>
        </Part>
      )}
      {linked.length > 0 && (
        <Part name={t('running.linkedTasks', { count: linked.length })}>
          <ul className="rowList">
            {linked.map(({ s, task }) => (
              <LeadRow
                key={s.id + '/' + task.id}
                name={task.title || t(`running.one_${task.kind}`)}
                about={titleOf(s) ?? names[s.client]}
                act={() => open({ pane: 'task', session: s.id, id: task.id })}
              />
            ))}
          </ul>
        </Part>
      )}
      {(!tree || here.length > 0 || !linked.length) && (
        <Part
          name={t('running.computer')}
          value={
            all.memory > 0 &&
            t('running.loadShort', {
              cpu: fmt.percent(all.cpu / 100),
              memory: fmt.bytes(all.memory),
            })
          }
        >
          <div className="rnUse" role="table">
            <UseHead />
            {here.map((s) => (
              <div role="row" key={s.id}>
                <span role="cell">
                  <button className="rnUnfold" onClick={() => open({ pane: 'session', id: s.id })}>
                    <Logo index={clients.indexOf(s.client)} />
                    <span className="cut">{titleOf(s) ?? names[s.client]}</span>
                  </button>
                </span>
                <Figures sum={loadOf(s)} />
              </div>
            ))}
            {!tree && !!containers?.containers.length && (
              <div role="row">
                <span role="cell">
                  <button className="rnUnfold" onClick={() => open({ pane: 'containers' })}>
                    <span className="cut">
                      {t('containers.count', { count: containers.containers.length })}
                    </span>
                  </button>
                </span>
                <Figures sum={boxes} />
              </div>
            )}
            {!tree && outside.length > 0 && (
              <div role="row">
                <span role="cell">
                  <button className="rnUnfold" onClick={() => open({ pane: 'outside' })}>
                    <span className="cut">{t('running.outside')}</span>
                  </button>
                </span>
                <Figures sum={outsideOf(live)} />
              </div>
            )}
            <div role="row" data-sum>
              <span role="cell">{t('running.processes', { count: all.count })}</span>
              <Figures sum={{ ...all, count: all.count + boxes.count }} />
            </div>
          </div>
          <small>
            {all.memory > 0 &&
              live.room > 0 &&
              t('running.ofComputer', {
                percent: fmt.percent(all.memory / live.room),
                room: fmt.bytes(live.room),
              }) + ' '}
            {t('running.countedOnce')}
          </small>
        </Part>
      )}
      {!tree && live.trees.length > 0 && (
        <Part name={t('running.worktrees', { count: live.trees.length })}>
          <ul className="rowList">
            {live.trees.map((x) => (
              <LeadRow
                key={x.id}
                name={x.branch ?? x.id}
                about={t('running.sessionsHere', {
                  count: counts.get(x.id) ?? 0,
                })}
                act={() => open({ pane: 'tree', id: x.id })}
              />
            ))}
          </ul>
        </Part>
      )}
    </>
  )
}

/** What runs in the folder and was started by nobody here. */
export function ProgramsPane({ live }: DetailsProps) {
  const { t, fmt } = useI18n()
  const { endProgram } = useActs()
  const list = live.programs
  const groups = [
    { key: 'left', list: list.filter((p) => p.left && !p.editor) },
    { key: 'others', list: list.filter((p) => !p.left && !p.editor) },
    { key: 'editor', list: list.filter((p) => p.editor) },
  ] as const
  const row = (p: LiveProgram) => (
    <li key={p.pid} className="row rnProgram">
      <span>
        <code>{p.label}</code>
        <small>
          <Elapsed since={p.since} /> · {fmt.bytes(p.load.memory)} · {fmt.percent(p.load.cpu / 100)} ·{' '}
          {t('running.processes', { count: p.load.count })}
          {' · PID ' + p.pid}
        </small>
      </span>
      {p.port && <SiteLink port={p.port} />}
      {!p.editor && (
        <StopButton
          end={() => endProgram(p)}
          name={p.label}
          sum={p.load}
          stays={t('running.stopProgram')}
        />
      )}
    </li>
  )
  return (
    <>
      <div className="eyeline">{t('running.programs', { count: list.length })}</div>
      <h2>{t('running.outside')}</h2>
      <p>{t('running.outsideBody')}</p>
      {groups.map(
        (g) =>
          g.list.length > 0 && (
            <Part key={g.key} name={t(`running.group_${g.key}`)}>
              <ul className="rowList">{g.list.map(row)}</ul>
            </Part>
          ),
      )}
    </>
  )
}
