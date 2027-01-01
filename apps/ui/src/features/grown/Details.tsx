import type { Check } from '@fledgent/contracts'
import {
  ChevronRight,
  ClipboardCheck,
  Copy,
  FileText,
  Map as MapIcon,
  MessagesSquare,
  Settings2,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { RuleText } from '../../components/RuleText'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { AutoTag } from '../grow/AutoTag'
import { SkillWarning } from '../grow/SkillWarning'
import { RuleDetails } from '../library/RuleDetails'
import { originOf, type Skill } from './growing'
import { Journey } from './Journey'
import { portOf, type Open, type Selection } from './model'
import { stageIcons, StatePill } from './Rail'
import { RemoveGrown } from './RemoveGrown'
import type { Tests } from './useTests'
import { nameOf, rangesOf, stages, type Way } from './ways'

type Props = {
  ctx: Ctx
  sel: Selection
  skills: Skill[]
  tests: Tests
  open: Open
  /** Opens the dialog that tests skills which the project has already. */
  test: (ids: string[]) => void
  close: () => void
}

/** Everything about one node, beside the map. */
export function Details(props: Props) {
  const { ctx, sel, skills, close } = props
  const x = sel.pane === 'skill' ? skills.find((x) => x.key === sel.key) : undefined
  // It can be dismissed or taken back while its details are open.
  if (sel.pane === 'skill' && !x) return null
  return (
    <DetailsPanel of={portOf(sel)} close={close}>
      {!x ? (
        <Body {...props} />
      ) : x.kind === 'text' ? (
        <OneSkill {...props} w={x.way} />
      ) : x.kind === 'rule' ? (
        <RuleDetails ctx={ctx} n={x.rule} />
      ) : (
        <CheckList ctx={ctx} x={x} checks={x.checks} />
      )}
    </DetailsPanel>
  )
}

function OneSkill({ ctx, tests, open, test, w }: Props & { w: Way }) {
  const { t } = useI18n()
  const [removing, remove] = useState(false)
  return (
    <>
      <DetailsTitle
        kind={<StatePill w={w} />}
        mark={<span className="tile">{w.file ? <FileText /> : <MessagesSquare />}</span>}
      >
        {w.label} {w.grown && <AutoTag of={w.grown.s} />}
      </DetailsTitle>
      {w.held && <SkillWarning ctx={ctx} adds={1} />}
      <Journey ctx={ctx} w={w} tests={tests} open={open} test={test} />
      {(w.skill || w.grown) && (
        <div className="grownActions">
          {w.skill && (
            <button className="btn small" onClick={() => ctx.copy(w.skill!.body)}>
              <Copy />
              {t('grown.copyText')}
            </button>
          )}
          {w.grown && (
            <>
              <button className="btn small" onClick={() => ctx.openSkill(w.grown!.s)}>
                <MapIcon />
                {t('grown.viewMap')}
              </button>
              <button className="btn small" onClick={() => remove(true)}>
                <Trash2 />
                {t('grown.remove')}
              </button>
            </>
          )}
        </div>
      )}
      {removing && w.grown && <RemoveGrown ctx={ctx} g={w.grown} close={() => remove(false)} />}
    </>
  )
}

/** The commands to run after a change, each with how it went. */
function CheckList({ ctx, x, checks }: { ctx: Ctx; x: Skill; checks: Check[] }) {
  const { t } = useI18n()
  return (
    <>
      <DetailsTitle
        kind={t('way.every')}
        mark={
          <span className="tile">
            <ClipboardCheck />
          </span>
        }
      >
        {x.name}
      </DetailsTitle>
      <ul className="oneByOne">
        {checks.map((c) => (
          <li key={c.id}>
            <span>
              <code>{c.command}</code>
              <small>
                {t('map.passFail', { passes: c.passes, fails: c.fails })} ·{' '}
                {t('common.sessions', { count: c.sessions.length })}
              </small>
            </span>
          </li>
        ))}
      </ul>
      <button className="btn" onClick={() => ctx.go('library')}>
        <Settings2 />
        {t('map.viewProfile')}
      </button>
    </>
  )
}

function Body({ ctx, sel, skills, open }: Props) {
  const { t } = useI18n()
  const { a, go } = ctx
  if (sel.pane === 'document') {
    const own = skills.filter((x) => x.file === sel.key)
    return (
      <>
        <DetailsTitle
          kind={sel.key.slice(0, -nameOf(sel.key).length - 1) || t('common.document')}
          mark={
            <span className="tile">
              <FileText />
            </span>
          }
        >
          {nameOf(sel.key)}
        </DetailsTitle>
        <Skills list={own} open={open} />
        <button className="btn" onClick={() => go('documents')}>
          <Settings2 />
          {t('grown.manageDocuments')}
        </button>
      </>
    )
  }
  if (sel.pane === 'client') {
    const own = skills.filter((x) => x.clients.includes(sel.key))
    return (
      <>
        <DetailsTitle
          kind={t('common.sessions', { count: a.scan.totals[sel.key] })}
          mark={
            <span className="tile">
              <MessagesSquare />
            </span>
          }
        >
          {names[sel.key]}
        </DetailsTitle>
        {!own.length && <p>{t('grown.taughtNothing')}</p>}
        <Skills list={own} open={open} />
        <button className="btn" onClick={() => go('settings')}>
          <Settings2 />
          {t('grown.manageSessions')}
        </button>
      </>
    )
  }
  return (
    <>
      <DetailsTitle
        kind={t('app.page_grown')}
        mark={
          <span className="tile">
            <stageIcons.draft />
          </span>
        }
      >
        {t('grown.howTitle')}
      </DetailsTitle>
      <ol className="journey">
        {stages.map((stage) => {
          const Icon = stageIcons[stage]
          return (
            <li key={stage} data-at="done">
              <i>
                <Icon />
              </i>
              <div>
                <h3>{t(`way.${stage}`)}</h3>
                <p>{t(`way.tell_${stage}`)}</p>
              </div>
            </li>
          )
        })}
      </ol>
      <ul className="points">
        <li>{t('grown.howUse')}</li>
        <li>{t('grown.howUndo')}</li>
      </ul>
    </>
  )
}

function Skills({ list, open }: { list: Skill[]; open: Open }) {
  const { t } = useI18n()
  if (!list.length) return null
  return (
    <section>
      <h3>{t('way.fromHere', { count: list.length })}</h3>
      <ul className="oneByOne">
        {list.map((x) => (
          <li key={x.key}>
            <button onClick={() => open({ pane: 'skill', key: x.key })}>
              <span>
                <b>{x.kind === 'rule' ? <RuleText text={x.name} /> : x.name}</b>
                <small>
                  {x.kind === 'text' && x.file
                    ? t('way.linesOf', { count: x.way.count, lines: rangesOf(x.way.skill) })
                    : originOf(x, t)}
                </small>
              </span>
              <StatePill w={x.kind === 'text' ? x.way : { ...plain, state: x.state }} />
              <ChevronRight />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
const plain = { step: 0, steps: 0 }
