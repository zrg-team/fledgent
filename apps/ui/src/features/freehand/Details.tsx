import { clientFacts, type Client, type Without } from '@fledgent/contracts'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { CopyLine } from '../../components/CopyLine'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { Prompt } from '../../components/Prompt'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { commandLine } from '../../lib/commands'
import type { ListState } from '../../lib/useAsk'
import type { Supplies } from '../demand/rows'
import { SupplyDetails } from '../demand/SupplyDetails'
import { SupplyList, type Look } from '../demand/SupplyList'
import { keptIn, type Session } from './counts'
import { commandFor, type Swap } from './examples'
import { portOf, type Open, type Selection } from './nodes'

type Props = {
  ctx: Ctx
  client: Client
  now: Session
  supplies: Supplies
  lists: Record<string, ListState>
  ask: (key: string) => void
  sel: Selection
  open: Open
  close: () => void
}

/** The options that take its own tools away. */
const withoutTools = ({ args = [], names = [], flag }: Without) => [
  ...args,
  ...(flag ? [flag, names.join(',')] : []),
]

/** Everything about one node, beside the map. */
export function Details(props: Props) {
  const [look, change] = useState<Look>({
    part: props.supplies.servers.length ? 'server' : 'skill',
    query: '',
  })
  const { sel } = props
  return (
    <DetailsPanel of={sel.pane + ('key' in sel ? sel.key : portOf(sel))} close={props.close}>
      <Body {...props} look={look} change={change} />
    </DetailsPanel>
  )
}

function Body({
  ctx,
  client,
  now,
  supplies,
  lists,
  ask,
  sel,
  open,
  look,
  change,
}: Props & { look: Look; change: (look: Look) => void }) {
  const { t } = useI18n()
  const { a } = ctx
  const name = { client: names[client] },
    { program, freehand } = clientFacts[client],
    { bash, mode, looksUp } = now
  if (sel.pane === 'supplies')
    return (
      <SupplyList
        ctx={ctx}
        client={client}
        supplies={supplies}
        look={look}
        change={change}
        open={(x) => open({ pane: x.kind, key: x.id, back: true })}
      />
    )
  if (sel.pane === 'server' || sel.pane === 'skill') {
    const list = sel.pane === 'server' ? supplies.servers : supplies.skills,
      x = list.find((x) => x.id === sel.key)
    // Another client may not have it.
    if (!x) return <p>{t(sel.pane === 'server' ? 'demand.noneHere' : 'demand.noneSkill', name)}</p>
    return (
      <SupplyDetails
        ctx={ctx}
        client={client}
        now={now}
        x={x}
        state={lists[x.id]}
        ask={() => ask(x.id)}
        back={sel.back ? () => open({ pane: 'supplies' }) : undefined}
      />
    )
  }
  if (sel.pane === 'task') {
    // The other client may not have this kind of tool.
    const task = freehand.replaced.find((x) => x.task === sel.key)
    if (!task) return null
    const note = bash && t.maybe('freehand.note_' + sel.key, name)
    return (
      <>
        <div className="eyeline">
          {t(bash ? 'freehand.replacedBy' : 'freehand.staysIn', { count: task.names.length, ...name })}
        </div>
        <h2>{t(`freehand.task_${task.task}`)}</h2>
        {!bash && <p>{t('freehand.wouldBe')}</p>}
        <Swaps ctx={ctx} list={task.names.map((x) => ({ name: x, command: commandFor(x, a) }))} />
        {note && <p>{note}</p>}
      </>
    )
  }
  if (sel.pane === 'kept') {
    const task = keptIn(client, mode === 'chosen').find((x) => x.task === sel.key)
    if (!task) return null
    const note = bash && t.maybe('freehand.keptNote_' + sel.key, name)
    return (
      <>
        <div className="eyeline">{t('freehand.staysIn', { count: task.names.length, ...name })}</div>
        <h2>{t(`freehand.kept_${task.task}`, name)}</h2>
        <Names of={task.names} />
        <section>
          <h3>{t('freehand.whyKept')}</h3>
          <p>{t(`freehand.kept_${task.task}Why`, name)}</p>
          {note && <p>{note}</p>}
        </section>
      </>
    )
  }
  if (sel.pane === 'own')
    return (
      <>
        <div className="eyeline">{t(bash ? 'freehand.ownReplaced' : 'freehand.ownTools')}</div>
        <h2>{t('freehand.builtin')}</h2>
        {freehand.replaced.map((x) => (
          <section key={x.task}>
            <h3>{t(`freehand.task_${x.task}`)}</h3>
            <Names of={x.names} />
          </section>
        ))}
      </>
    )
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
        <p>{t(bash || looksUp ? 'freehand.optionsBody' : 'freehand.optionsNone', name)}</p>
        {bash && (
          <section>
            <h3>{t('freehand.optionsBash')}</h3>
            <pre className="codeText">
              {freehand.off.tools.config
                ? JSON.stringify(freehand.off.tools.config, null, 2)
                : commandLine([program, ...withoutTools(freehand.off.tools)])}
            </pre>
          </section>
        )}
        {looksUp && (
          <section>
            <h3>{t('freehand.supplies')}</h3>
            <p>{t('freehand.optionsLook', name)}</p>
          </section>
        )}
        <small>{t('freehand.versions')}</small>
      </>
    )
  const programs = a.freehand?.commands ?? []
  return (
    <>
      <div className="eyeline">Freehand</div>
      <h2>{t(bash || looksUp ? 'freehand.howItWorks' : 'freehand.isOff')}</h2>
      {!bash && !looksUp && <p>{t('freehand.isOffBody', name)}</p>}
      {bash && (
        <section>
          <h3>{t('freehand.bashTitle')}</h3>
          <ul className="points">
            <li>{t('freehand.shellFolder', name)}</li>
            <li>{t('freehand.shellApproval', name)}</li>
            <li>{t('freehand.shellOrder')}</li>
          </ul>
        </section>
      )}
      {looksUp && (
        <section>
          <h3>{t('freehand.lookTitle')}</h3>
          <ul className="points">
            <li>{t('freehand.lookFind')}</li>
            <li>{t('freehand.lookCall', name)}</li>
            <li>{t('freehand.lookAll')}</li>
          </ul>
        </section>
      )}
      {bash && programs.length > 0 && (
        <section>
          <h3>{t('freehand.programs')}</h3>
          <Names of={programs} />
        </section>
      )}
    </>
  )
}

const Names = ({ of }: { of: readonly string[] }) => (
  <div className="refList">
    {of.map((x) => (
      <code key={x}>{x}</code>
    ))}
  </div>
)

/** Each tool with the command that takes its place, ready to copy. */
function Swaps({ ctx, list }: { ctx: Ctx; list: Swap[] }) {
  return (
    <ul className="swaps">
      {list.map((x) => (
        <li key={x.name}>
          <b>{x.name}</b>
          <CopyLine text={x.command} copy={ctx.copy} />
        </li>
      ))}
    </ul>
  )
}
