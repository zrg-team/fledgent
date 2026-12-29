import { isolation, nativeTools, openCodePolicies, type Route } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { ArrowRight, ListTree, LoaderCircle } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { CopyLine } from '../../components/CopyLine'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { Notice } from '../../components/Notice'
import { Prompt } from '../../components/Prompt'
import { useI18n } from '../../i18n/I18nProvider'
import { names, originLabel } from '../../lib/clients'
import { commandLine, toolsCommand } from '../../lib/commands'
import { describe, serverTitle } from '../../lib/servers'
import { commandFor, serverSwaps, type Swap } from './examples'
import { portOf, type Selection } from './nodes'
import type { ListState } from './useToolLists'

type Props = {
  ctx: Ctx
  sel: Selection
  lists: Record<string, ListState>
  ask: (key: string) => void
  close: () => void
}

/** Everything about one node, beside the map. */
export function Details(props: Props) {
  return (
    <DetailsPanel of={props.sel.pane + portOf(props.sel)} close={props.close}>
      <Body {...props} />
    </DetailsPanel>
  )
}

function Body({ ctx, sel, lists, ask }: Props) {
  const { t } = useI18n()
  const { a, client } = ctx
  const name = { client: names[client] }
  if (sel.pane === 'task') {
    // The other client may not have this kind of tool.
    const task = nativeTools[client].replaced.find((x) => x.task === sel.key)
    if (!task) return null
    const note = t.maybe('freehand.note_' + sel.key, name)
    return (
      <>
        <div className="eyeline">{t('freehand.replacedBy', { count: task.names.length })}</div>
        <h2>{t(`freehand.task_${task.task}`)}</h2>
        <Swaps ctx={ctx} list={task.names.map((x) => ({ name: x, command: commandFor(x, a) }))} />
        {note && <p>{note}</p>}
      </>
    )
  }
  if (sel.pane === 'kept') {
    const task = nativeTools[client].kept.find((x) => x.task === sel.key)
    if (!task) return null
    const note = t.maybe('freehand.keptNote_' + sel.key, name)
    return (
      <>
        <div className="eyeline">{t('freehand.staysIn', { count: task.names.length, ...name })}</div>
        <h2>{t(`freehand.kept_${task.task}`, name)}</h2>
        <div className="refList">
          {task.names.map((x) => (
            <code key={x}>{x}</code>
          ))}
        </div>
        <section>
          <h3>{t('freehand.whyKept')}</h3>
          <p>{t(`freehand.kept_${task.task}Why`, name)}</p>
          {note && <p>{note}</p>}
        </section>
      </>
    )
  }
  if (sel.pane === 'server') {
    const r = a.freehand?.routes?.find((x) => x.key === sel.key && x.enabled)
    return r ? <Server ctx={ctx} r={r} state={lists[r.key] ?? {}} ask={() => ask(r.key)} /> : null
  }
  if (sel.pane === 'guide')
    return (
      <>
        <h2>{t('freehand.guide')}</h2>
        <Prompt ctx={ctx} />
      </>
    )
  if (sel.pane === 'options')
    return (
      <>
        <h2>{t('freehand.options')}</h2>
        <p>{t('freehand.optionsBody', name)}</p>
        <pre className="codeText">
          {client === 'opencode'
            ? JSON.stringify({ permission: isolation.opencode, policies: openCodePolicies }, null, 2)
            : client + ' ' + commandLine(isolation[client])}
        </pre>
        <small>{t('freehand.versions')}</small>
      </>
    )
  const programs = a.freehand?.commands ?? []
  return (
    <>
      <div className="eyeline">Freehand</div>
      <h2>{t('freehand.shellTitle')}</h2>
      <ul className="points">
        <li>{t('freehand.shellServers', name)}</li>
        <li>{t('freehand.shellFolder', name)}</li>
        <li>{t('freehand.shellApproval', name)}</li>
        <li>{t('freehand.shellOrder')}</li>
      </ul>
      {programs.length > 0 && (
        <section>
          <h3>{t('freehand.programs')}</h3>
          <div className="refList">
            {programs.map((x) => (
              <code key={x}>{x}</code>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

function Server({ ctx, r, state, ask }: { ctx: Ctx; r: Route; state: ListState; ask: () => void }) {
  const { t } = useI18n()
  const list = serverSwaps(r, t)
  return (
    <>
      <div className="eyeline">
        {originLabel(t, r.origin)} · {r.transport === 'http' ? 'HTTP' : 'stdio'}
        {list && ' · ' + t('freehand.serverTools', { count: list.length })}
      </div>
      <h2>{serverTitle(r, t)}</h2>
      <p>{describe(r, t)}</p>
      {r.issue && <Notice kind="warn">{translateText(r.issue, t)}</Notice>}
      {state.problem && <Notice kind="warn">{translateText(state.problem, t)}</Notice>}
      {!list && (
        <section>
          <button className="btn" disabled={state.asking} onClick={ask}>
            {state.asking ? <LoaderCircle className="turning" /> : <ListTree />}
            {t(state.asking ? 'freehand.serverCounting' : 'freehand.serverAsk')}
          </button>
          <small>{t('freehand.countHint')}</small>
        </section>
      )}
      <section>
        <h3>{t('freehand.lookUp')}</h3>
        <Swaps
          ctx={ctx}
          list={[
            { command: 'freehand mcp', about: t('freehand.lookUpServers') },
            { command: toolsCommand(r.name), about: t('freehand.lookUpTools') },
          ]}
        />
      </section>
      {list && list.length > 0 && (
        <section>
          <h3>{t('freehand.callTools')}</h3>
          <Swaps ctx={ctx} list={list} />
        </section>
      )}
      {list?.length === 0 && <p>{t('freehand.noTools')}</p>}
      <button className="link" onClick={() => ctx.go('mcp')}>
        {t('freehand.manageServers')} <ArrowRight size={15} />
      </button>
    </>
  )
}

/** Each tool with the command that takes its place, ready to copy. */
function Swaps({ ctx, list }: { ctx: Ctx; list: (Omit<Swap, 'name'> & { name?: string })[] }) {
  return (
    <ul className="swaps">
      {list.map((x) => (
        <li key={x.command}>
          {x.name && <b>{x.name}</b>}
          {x.about && (
            <small className="cut" title={x.about}>
              {x.about}
            </small>
          )}
          <CopyLine text={x.command} copy={ctx.copy} />
        </li>
      ))}
    </ul>
  )
}
