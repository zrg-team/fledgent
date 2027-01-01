import { clients, type Guides, type SyncLook } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import {
  Activity,
  Bell,
  Blocks,
  Brain,
  Cable,
  ChevronRight,
  Container,
  FileCheck,
  Files,
  FolderOpen,
  GitBranch,
  GitCompare,
  Globe,
  GraduationCap,
  History,
  ScrollText,
  Sprout,
  ToggleRight,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { useMemo } from 'react'
import type { Ctx } from '../../app/context'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { total } from '../../lib/agent'
import { names, namesOf } from '../../lib/clients'
import { folderSkills, kitOf } from '../../lib/kit'
import type { LiveState } from '../../lib/useLive'
import { inUse } from '../../lib/ways'
import { eventDetail } from '../activity/eventDetail'
import { aboutKind } from '../activity/kinds'
import { AgentAvatar } from '../agents/AgentAvatars'
import { money } from '../costs/model'
import { countOn, useFeatures } from '../features/useFeatures'
import { waitsIn } from '../memory/tidy/model'
import { wantTidy } from '../memory/tidy/useTidy'
import { commandOf, nameOf, website } from '../preview/model'
import { sumUp } from '../sync/model'
import { useApprovals } from '../team/approvals'
import { runs as isOn } from '../running/runs'
import { useContainers } from '../running/useContainers'
import { showLive } from '../terminals/seen'
import { Thumb } from './Glance'
import { connected, hurdle, hurdles, type Reveal } from './model'
import { Days } from './pictures'
import { SummarySection } from './SummarySection'
import { TaskSummary } from './TaskSummary'
import type { Whole } from './useWhole'

type Project = { ctx: Ctx; whole: Whole }
type Props = Project & {
  now: LiveState
  guides?: Guides
  look?: SyncLook
  autoSync: boolean
  reveal: Reveal
}

export function Summary(props: Props) {
  const { ctx, whole, now } = props
  return (
    <main className="summaryPage">
      <div className="projectSummary">
        <ProjectHeader ctx={ctx} whole={whole} />
        <Attention {...props} />
        <div className="summaryGrid">
          <Sessions ctx={ctx} whole={whole} now={now} />
          <TaskSummary ctx={ctx} />
          <LatestResults ctx={ctx} whole={whole} />
          <RecentActivity ctx={ctx} />
          <Resources {...props} />
        </div>
      </div>
    </main>
  )
}

function ProjectHeader({ ctx, whole }: Project) {
  const { t, fmt } = useI18n()
  const { a, go } = ctx
  const { branches, week, bytes, usageProblem, storageProblem, unscanned } = whole
  const branch = branches?.[0]?.branch
  const missing = t(
    usageProblem ? 'overview.unavailable' : unscanned ? 'common.notScanned' : 'common.reading',
  )
  return (
    <header className="summaryHero card">
      <div className="summaryProject">
        <AgentAvatar id={a.id} />
        <div>
          <h2 className="cut" title={a.name}>
            {a.name}
          </h2>
          <button className="summaryFolder" title={a.root} onClick={() => go('files')}>
            <FolderOpen />
            <span className="cut">{a.root}</span>
          </button>
          {branch && (
            <span className="summaryBranch" title={branch}>
              <GitBranch />
              <span className="cut">{branch}</span>
            </span>
          )}
        </div>
      </div>
      <div className="summaryMetrics">
        <button onClick={() => go('agentTerminals')}>
          <span>{t('app.page_agentTerminals')}</span>
          <strong>{ctx.firstRead ? '…' : fmt.number(total(a))}</strong>
          <Days daily={a.scan.daily} days={14} />
        </button>
        <button onClick={() => go('costs')} title={!week ? missing : fmt.number(week.tokens)}>
          <span>{t('overview.tokens')}</span>
          <strong>{week ? fmt.compact(week.tokens) : '—'}</strong>
        </button>
        <button onClick={() => go('costs')} title={week ? undefined : missing}>
          <span>{t('overview.cost')}</span>
          <strong>{week ? money(fmt, week) : '—'}</strong>
          {!!week?.unknown && <small data-tone="ask">{t('costs.kindPartly')}</small>}
        </button>
        <button
          onClick={() => go('storage')}
          title={storageProblem ? t('overview.unavailable') : undefined}
        >
          <span>{t('app.page_storage')}</span>
          <strong>{bytes === undefined ? '—' : fmt.bytes(bytes)}</strong>
        </button>
      </div>
    </header>
  )
}

function Attention({ ctx, whole, reveal }: Props) {
  const { t } = useI18n()
  const { a, go } = ctx
  const { questions, drafts, lost, nodes } = whole.waiting
  const approvals = useApprovals(
    ctx.terminals.list.some((x) => x.member && x.agent === a.id && !x.ended && !x.run),
  ).filter((x) => x.agent === a.id)
  const actions = [
    {
      count: questions.length,
      key: 'replies',
      open: () => (questions.length === 1 ? showLive(ctx, questions[0]) : go('running')),
    },
    { count: approvals.length, key: 'approvals', open: () => go('running') },
    {
      count: drafts.length,
      key: 'reviews',
      open: () =>
        reveal(
          nodes.filter((x) => x !== 'memory'),
          'skill-' + drafts[0].key,
        ),
    },
    { count: lost.length, key: 'lost', open: () => reveal(['memory'], 'memory') },
    {
      count: waitsIn(whole.tidy).length,
      key: 'changes',
      open: () => {
        wantTidy()
        go('memory')
      },
    },
  ] as const
  if (!actions.some((x) => x.count)) return null
  return (
    <section className="summaryAttention">
      <h2>
        <Bell />
        {t('overview.attention')}
      </h2>
      {actions.map(
        ({ count, key, open }) =>
          count > 0 && (
            <button key={key} onClick={open}>
              {t(`overview.${key}`, { count })}
              <ChevronRight />
            </button>
          ),
      )}
    </section>
  )
}

function Sessions({ ctx, whole: { runs }, now }: Project & { now: LiveState }) {
  const { t, fmt } = useI18n()
  const unread = now.live?.unread
  const all = () => ctx.go('running')
  const boxes = useContainers(ctx.a.id, false).seen?.containers.filter(isOn).length
  return (
    <SummarySection
      icon={Activity}
      title={t('overview.live')}
      count={runs && fmt.number(runs.length)}
      open={all}
    >
      {now.problem ? (
        <p role="status">{translateText(now.problem, t)}</p>
      ) : (
        !!unread?.length && (
          <p role="status">{t('running.unread', { clients: fmt.list(namesOf(unread)) })}</p>
        )
      )}
      {!runs?.length && !boxes && !now.problem && (
        <div className="summaryEmpty">
          <p>{t(runs ? 'overview.noSessions' : 'common.reading')}</p>
          {runs && (
            <button className="btn small" onClick={() => ctx.go('agentTerminals')}>
              {t('app.page_agentTerminals')}
              <ChevronRight />
            </button>
          )}
        </div>
      )}
      {runs?.slice(0, 5).map((run) => (
        <button
          className="summaryRow"
          key={run.id}
          data-state={run.state}
          title={run.title || undefined}
          onClick={() => showLive(ctx, run)}
        >
          <Logo index={clients.indexOf(run.client)} />
          <span className="cut">{run.title || t('running.untitled')}</span>
          <span className="hide">{names[run.client]}</span>
          <small className="summaryStatus">{t(`running.state_${run.state}`)}</small>
        </button>
      ))}
      {!!boxes && (
        <button className="summaryRow" data-state="working" onClick={all}>
          <Container />
          <span className="cut">{t('containers.count', { count: boxes })}</span>
          <small className="summaryStatus">{t('containers.state_running')}</small>
        </button>
      )}
      {runs && runs.length > 5 && (
        <button className="summaryMore" onClick={all}>
          {t('overview.others', { count: runs.length - 5 })}
        </button>
      )}
    </SummarySection>
  )
}

function LatestResults({ ctx, whole: { results, resultsProblem } }: Project) {
  const { t, fmt } = useI18n()
  const { a, go } = ctx
  const files = useMemo(() => [...(results?.files ?? [])].sort((x, y) => y.at - x.at), [results])
  const count = files.length + Number(!!results?.site)
  return (
    <SummarySection
      icon={FileCheck}
      title={t('overview.results')}
      open={() => go('results')}
      count={results && fmt.number(count) + (results.more ? '+' : '')}
    >
      {resultsProblem && <p role="status">{translateText(resultsProblem, t)}</p>}
      {!resultsProblem && !count && (
        <p className="summaryEmpty">{t(results ? 'overview.noResults' : 'preview.looking')}</p>
      )}
      {results?.site && (
        <button className="summaryRow" onClick={() => go('results', website)}>
          <Globe />
          <span>
            <b>{t('preview.site')}</b>
            <small className="cut">{commandOf(results.site)}</small>
          </span>
          <ChevronRight />
        </button>
      )}
      {files.slice(0, results?.site ? 2 : 3).map((file) => (
        <button
          className="summaryRow"
          key={file.path}
          title={file.path}
          onClick={() => go('results', file.path)}
        >
          <Thumb agent={a.id} x={file} />
          <span>
            <b className="cut">{nameOf(file, t)}</b>
            {file.title && file.title !== file.path && <small className="cut">{file.path}</small>}
          </span>
          <small>{fmt.moment(file.at)}</small>
        </button>
      ))}
    </SummarySection>
  )
}

function RecentActivity({ ctx }: { ctx: Ctx }) {
  const { t, fmt } = useI18n()
  const { a, go } = ctx
  return (
    <SummarySection icon={History} title={t('overview.activity')} open={() => go('log')}>
      {!a.events.length && <p className="summaryEmpty">{t('overview.noActivity')}</p>}
      {a.events.slice(0, 3).map((event, i) => {
        const { icon: Icon, page } = aboutKind(event.kind)
        const detail = eventDetail(event, t, fmt, a)
        return (
          <button className="summaryRow" key={i} title={detail} onClick={() => go(page ?? 'log')}>
            <Icon />
            <span>
              <b className="cut">{t.maybe('activity.event_' + event.kind) ?? event.kind}</b>
              {detail && <small className="cut">{detail}</small>}
            </span>
            <small>{fmt.moment(event.at)}</small>
          </button>
        )
      })}
    </SummarySection>
  )
}

function Resources({ ctx, whole, guides, reveal, look, autoSync }: Props) {
  const { t, fmt } = useI18n()
  const { a, go } = ctx
  const own = connected(a),
    features = useFeatures(ctx)
  const gaps = look && sumUp(look, a, own, autoSync).open.length
  const docs = new Set([
    ...Object.keys(a.documents?.files ?? {}),
    ...whole.skills.flatMap((s) => (s.file ? [s.file] : [])),
  ])
  const link = (
    Icon: LucideIcon,
    title: string,
    value: number | string | undefined,
    open: () => void,
  ) => (
    <button className="summaryLink" onClick={open}>
      <Icon />
      <span>{title}</span>
      <b>{typeof value === 'number' ? fmt.number(value) : (value ?? '—')}</b>
    </button>
  )
  return (
    <aside className="card summaryResources">
      <section>
        <h2>{t('overview.knowledge')}</h2>
        {link(
          Brain,
          t('app.page_memory'),
          whole.unread ? t('overview.unavailable') : whole.memory?.list.length,
          () => go('memory'),
        )}
        {link(Sprout, t('overview.learnedSkills'), whole.skills.filter((x) => x.has).length, () =>
          go('grown'),
        )}
        {link(Files, t('app.page_documents'), docs.size, () => go('documents'))}
        {link(
          ScrollText,
          t('guides.title'),
          guides && guides.files.length + Number(!!a.policy.instructions),
          () => reveal(['instructions'], 'tool-instructions'),
        )}
      </section>
      <section>
        <h2>{t('app.integrations')}</h2>
        {link(GraduationCap, t('map.kitTitle'), folderSkills(kitOf(a)).length, () => go('skills'))}
        {link(Cable, t('map.servers'), a.freehand?.routes?.filter((r) => inUse(a, r)).length ?? 0, () =>
          go('mcp'),
        )}
        {!!a.policy.apps?.length &&
          link(Blocks, t('app.page_agentApps'), a.policy.apps.length, () => go('agentApps'))}
        {link(Wrench, t('map.cliTools'), a.freehand?.commands?.length ?? 0, () =>
          reveal(['cli'], 'tool-cli'),
        )}
        {link(ToggleRight, t('app.page_features'), t('features.count', countOn(features)), () =>
          go('features'),
        )}
      </section>
      <section>
        <h2>{t('overview.clients')}</h2>
        {!own.length && (
          <button className="summaryLink" onClick={() => reveal(['in-clients'], 'clients')}>
            {t('overview.addClient')}
            <ChevronRight />
          </button>
        )}
        {own.map((c) => {
          const why = hurdle(a, c)
          return (
            <button className="summaryLink" key={c} onClick={() => reveal(['client-' + c], 'dest-' + c)}>
              <Logo index={clients.indexOf(c)} />
              <span>{names[c]}</span>
              <small data-tone={why ? 'ask' : undefined}>
                {t(why ? hurdles[why] : 'common.state_ready')}
              </small>
            </button>
          )
        })}
        {!!gaps && (
          <button
            className="summaryLink"
            data-tone="ask"
            onClick={() => reveal(['alike'], 'dest-' + own.at(-1))}
          >
            <GitCompare />
            <span>{t('sync.open', { count: gaps })}</span>
            <ChevronRight />
          </button>
        )}
      </section>
    </aside>
  )
}
