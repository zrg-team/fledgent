import { type Note } from '@fledgent/contracts'
import {
  ArrowRight,
  Check,
  ChevronRight,
  ClipboardCheck,
  Copy,
  FileText,
  ListChecks,
  Map as MapIcon,
  MessagesSquare,
  Settings2,
  Trash2,
  X,
} from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Notice } from '../../components/Notice'
import { Origin } from '../../components/Origin'
import { RuleText } from '../../components/RuleText'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { needsUser } from '../../lib/evaluation'
import { cameFrom } from '../../lib/skills'
import { AutoTag } from '../grow/AutoTag'
import { Journey } from './Journey'
import { portOf, type Open, type Selection } from './model'
import { stageIcons, StatePill } from './Rail'
import { RemoveGrown } from './RemoveGrown'
import type { Tests } from './useTests'
import { nameOf, rangesOf, stages, type Way } from './ways'

type Props = {
  ctx: Ctx
  sel: Selection
  ways: Way[]
  tests: Tests
  open: Open
  /** Opens the dialog that tests skills which the project has already. */
  test: (ids: string[]) => void
  close: () => void
}

/** Everything about one node, beside the map. */
export function Details(props: Props) {
  const { sel, ways, close } = props
  const way = sel.pane === 'skill' ? ways.find((w) => w.key === sel.key) : undefined
  // It can be dismissed or taken back while its details are open.
  if (sel.pane === 'skill' && !way) return null
  return (
    <DetailsPanel of={portOf(sel)} close={close}>
      {way ? <OneSkill {...props} w={way} /> : <Body {...props} />}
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

function Body({ ctx, sel, ways, open }: Props) {
  const { t } = useI18n()
  const { a, go, send } = ctx
  const [accepting, accept] = useState(false)
  async function acceptAll() {
    accept(true)
    for (const n of a.pending) if (!(await send({ op: 'review', key: n.id, action: 'adopt' }))) break
    accept(false)
  }
  if (sel.pane === 'document') {
    const own = ways.filter((w) => w.file === sel.key)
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
    const own = ways.filter((w) => w.clients.includes(sel.key)),
      from = (n: Note) => cameFrom(n.sessions, sel.key)
    const rules = a.policy.rules.filter(from),
      waiting = a.pending.filter(from)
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
        {!own.length && !rules.length && !waiting.length && <p>{t('grown.taughtNothing')}</p>}
        <Skills list={own} open={open} />
        {!!(rules.length + waiting.length) && (
          <section>
            <h3>{t('grown.conventions')}</h3>
            <Rules ctx={ctx} waiting={waiting} rules={rules} />
          </section>
        )}
        <button className="btn" onClick={() => go('settings')}>
          <Settings2 />
          {t('grown.manageSessions')}
        </button>
      </>
    )
  }
  if (sel.pane === 'rules')
    return (
      <>
        <DetailsTitle
          kind={t('way.every')}
          mark={
            <span className="tile">
              <ListChecks />
            </span>
          }
        >
          {t('grown.conventions')}
        </DetailsTitle>
        {!!a.pending.length && (
          <section>
            <h3>{t('way.waiting')}</h3>
            {needsUser(a) && <Notice>{t('inbox.draftOpen')}</Notice>}
            <Rules ctx={ctx} waiting={a.pending} rules={[]} />
            <div className="detailsActs">
              {a.pending.length > 1 && (
                <button className="btn primary small" disabled={accepting} onClick={acceptAll}>
                  <Check />
                  {t('way.acceptAll')}
                </button>
              )}
              <button className="btn small" onClick={() => go('inbox')}>
                {t('common.pendingReview')}
                <ArrowRight />
              </button>
            </div>
          </section>
        )}
        {!!a.policy.rules.length && (
          <section>
            <h3>{t('way.has')}</h3>
            <Rules ctx={ctx} waiting={[]} rules={a.policy.rules} />
          </section>
        )}
      </>
    )
  if (sel.pane === 'commands')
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
          {t('map.checkCommands')}
        </DetailsTitle>
        <ul className="oneByOne">
          {[...a.policy.checks, ...a.policy.automatic].map((c) => (
            <li key={c.id}>
              <span>
                <code>{c.command}</code>
                <small>
                  {t('way.passed', { count: c.passes })} ·{' '}
                  {t('common.sessions', { count: c.sessions.length })}
                </small>
              </span>
            </li>
          ))}
        </ul>
      </>
    )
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

function Skills({ list, open }: { list: Way[]; open: Open }) {
  const { t } = useI18n()
  if (!list.length) return null
  return (
    <section>
      <h3>{t('way.fromHere', { count: list.length })}</h3>
      <ul className="oneByOne">
        {list.map((w) => (
          <li key={w.key}>
            <button onClick={() => open({ pane: 'skill', key: w.key })}>
              <span>
                <b>{w.label}</b>
                <small>
                  {w.file
                    ? t('way.linesOf', { count: w.count, lines: rangesOf(w.skill) })
                    : t('common.sessions', { count: w.count })}
                </small>
              </span>
              <StatePill w={w} />
              <ChevronRight />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Conventions, and those that wait with the two answers beside them. */
function Rules({ ctx: { send }, waiting, rules }: { ctx: Ctx; waiting: Note[]; rules: Note[] }) {
  const { t } = useI18n()
  const say = (n: Note, action: 'adopt' | 'dismiss') => () =>
    void send({ op: 'review', key: n.id, action })
  return (
    <ul className="oneByOne">
      {waiting.map((n) => (
        <li key={n.id} data-asks>
          <span>
            <span>
              <RuleText text={n.text} />
            </span>
            <small>
              <Origin n={n} />
            </small>
          </span>
          <button
            className="btn small"
            aria-label={t('way.accept') + ' · ' + n.text}
            onClick={say(n, 'adopt')}
          >
            <Check />
            {t('way.accept')}
          </button>
          <button
            className="iconBtn small"
            data-tip={t('common.dismiss')}
            aria-label={t('common.dismiss') + ' · ' + n.text}
            onClick={say(n, 'dismiss')}
          >
            <X />
          </button>
        </li>
      ))}
      {rules.map((n) => (
        <li key={n.id}>
          <span>
            <span>
              <RuleText text={n.text} /> <AutoTag of={n} />
            </span>
            <small>
              <Origin n={n} />
            </small>
          </span>
        </li>
      ))}
    </ul>
  )
}
