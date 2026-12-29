import { clients, type Client, type Mismatch, type SyncLook } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { Cable, Check, ChevronDown, Equal, EqualNot, GraduationCap, ScrollText, Undo2 } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { lacking, sumUp, type Settled, type Sum } from '../sync/model'
import type { Shared } from './Board'
import { connected } from './model'
import { Item, Quick, Rest, Row, Scroll, someOf } from './parts'

const icons = { instructions: ScrollText, skills: GraduationCap, servers: Cable }
const most = 5
/** So many are solved with one request. */
const atOnce = 500

type Props = Pick<Shared, 'ctx' | 'folds'>

/** Whether the clients know the same, and the button that makes them alike. */
export function Alike({ ctx, folds, look }: Props & { look?: SyncLook }) {
  const { t } = useI18n()
  const own = connected(ctx.a)
  if (!look || !own.length) return null
  const sum = sumUp(look, ctx.a, own),
    { open, settled, counts, safe } = sum,
    same = own.length > 1 ? t('sync.same') : t('sync.sameOne')
  if (!open.length && !settled.length)
    return own.length > 1 ? (
      <div className="nodePart whSame">
        <Equal />
        <small>{same}</small>
      </div>
    ) : null
  const Icon = open.length ? EqualNot : Equal
  return (
    <div className="nodePart">
      <Row id="alike" folds={folds} label={t('sync.about')} name="whWho">
        <Icon />
        <span>
          <b className="cut">{open.length ? t('sync.open', { count: open.length }) : same}</b>
          {open.length ? (
            <small className="whCounts">
              {counts.map(({ area, count }) => {
                const Area = icons[area],
                  words = t(`sync.${area}`, { count })
                return (
                  <span key={area} role="img" aria-label={words} data-tip={words}>
                    <Area />
                    {count}
                  </span>
                )
              })}
            </small>
          ) : (
            <small className="cut">{t('sync.settled', { count: settled.length })}</small>
          )}
        </span>
        {safe.length > 0 && (
          <Quick
            icon={Check}
            as="asks"
            name={t('sync.solve', { count: safe.length })}
            tip={t('sync.solveAbout')}
            disabled={ctx.working}
            // Only what is in the list, and not what a client misses that nobody uses here.
            act={() => ctx.send({ op: 'syncSolve', picks: safe.slice(0, atOnce).map((gap) => ({ gap })) })}
          />
        )}
      </Row>
      {folds.isOpen('alike') && <Differences ctx={ctx} folds={folds} sum={sum} own={own} />}
    </div>
  )
}

function Differences({ ctx, folds, sum, own }: Props & { sum: Sum; own: Client[] }) {
  const { t } = useI18n()
  const { open, settled, choice } = sum,
    shown = someOf(open, most, folds, 'alike', (g) => 'gap-' + g.id),
    more = open.length - shown.length,
    back = folds.isOpen('in-settled')
  return (
    <div className="nodeBody whBody">
      {/* Before the list, because that can have a hundred of them. */}
      {choice > 1 && <OneRule ctx={ctx} sum={sum} own={own} />}
      {open.length > 0 && (
        <div className="nodeLines">
          {shown.map((g) => (
            <Difference key={g.id} ctx={ctx} folds={folds} g={g} own={own} />
          ))}
        </div>
      )}
      {open.length > most && <Rest id="alike" folds={folds} more={more} />}
      {settled.length > 0 && (
        <div className="nodeLines">
          <button
            type="button"
            className="nodeLine"
            aria-expanded={back}
            onClick={() => folds.toggle('in-settled')}
          >
            <Check />
            <span>{t('sync.settled', { count: settled.length })}</span>
            <ChevronDown className="whSign" />
          </button>
          {back && <Back ctx={ctx} list={settled} />}
        </div>
      )}
    </div>
  )
}

/** One rule for everything where nothing shows the right side. Nobody decides a hundred one by one. */
function OneRule({ ctx, sum: { safe, choice }, own }: { ctx: Ctx; sum: Sum; own: Client[] }) {
  const { t } = useI18n()
  const [rule, choose] = useState<'newer' | 'most' | Client>('newer')
  return (
    <div className="whAdd whRule">
      <small>{t('sync.rest', { count: choice })}</small>
      <div className="whActs">
        <select
          aria-label={t('sync.restLabel')}
          value={rule}
          onChange={(e) => choose(e.target.value as typeof rule)}
        >
          <option value="newer">{t('sync.rest_newer')}</option>
          {own.length > 2 && <option value="most">{t('sync.rest_most')}</option>}
          {own.map((c) => (
            <option key={c} value={c}>
              {t('sync.rest_one', { client: names[c] })}
            </option>
          ))}
        </select>
        <Quick
          icon={Check}
          as="main"
          name={t('sync.solve', { count: safe.length + choice })}
          tip={t('sync.solveAbout')}
          disabled={ctx.working}
          act={() => ctx.send({ op: 'syncSolve', rest: rule })}
        />
      </div>
    </div>
  )
}

/** What is settled, and the way back. */
function Back({ ctx, list }: { ctx: Ctx; list: Settled[] }) {
  const { t } = useI18n()
  const solved = list.filter((x) => x.by === 'solve').map((x) => x.id)
  return (
    <>
      <Scroll>
        {list.map((x) => {
          const Icon = icons[x.area]
          return (
            <div key={x.id} className="nodeLine isFact" title={x.title}>
              <Icon />
              <span>
                <span className="cut">{x.title}</span>
                <small className="cut">{t(x.alike ? 'sync.solved' : 'sync.left')}</small>
              </span>
              <Quick
                icon={Undo2}
                plain
                name={t('sync.back')}
                disabled={ctx.working}
                act={() =>
                  x.by === 'solve'
                    ? ctx.send({ op: 'syncUndo', gaps: [x.id] })
                    : ctx.send({ op: 'syncLeave', gap: x.id, back: true })
                }
              />
            </div>
          )
        })}
      </Scroll>
      {solved.length > 1 && (
        <div className="whActs">
          <Quick
            icon={Undo2}
            name={t('sync.allBack')}
            disabled={ctx.working}
            act={() => ctx.send({ op: 'syncUndo', gaps: solved })}
          />
        </div>
      )}
    </>
  )
}

/** What one client has and another one does not, each version of it, and which one counts. */
function Difference({ ctx, folds, g, own }: Props & { g: Mismatch; own: Client[] }) {
  const { t, fmt } = useI18n()
  // Another client is only named when nobody else has it.
  const known = (all: Client[]) => (all.some((c) => own.includes(c)) ? all.filter((c) => own.includes(c)) : all),
    list = (all: Client[]) => fmt.list(known(all).map((c) => names[c]))
  const has = g.sides.flatMap((s) => s.clients),
    [only] = g.sides,
    lack = list(lacking(g))
  const pick = (side?: string) => () => ctx.send({ op: 'syncSolve', picks: [{ gap: g.id, side }] })
  const [name, about] =
    g.how === 'route'
      ? [t('sync.route'), t('sync.routeAbout')]
      : [t('sync.tell', { clients: lack }), t('sync.tellAbout')]
  const Icon = icons[g.area]
  return (
    <Item
      id={'gap-' + g.id}
      folds={folds}
      icon={<Icon />}
      name={g.title}
      title={g.title}
      note={
        g.state === 'differs'
          ? t('sync.differs', { count: g.sides.length })
          : t(g.state === 'unread' ? 'sync.unread' : 'sync.missing', { clients: lack })
      }
      end={g.state !== 'unread' && known(has).map((c) => <Who key={c} c={c} />)}
    >
      {g.why && <p>{translateText(g.why, t)}</p>}
      {g.parts?.map((p) => (
        <p key={p.what}>{t(`sync.part_${p.what}`, { names: p.names.join(', ') })}</p>
      ))}
      {!!g.files?.length && <p>{t('sync.files', { files: g.files.join(', ') })}</p>}
      {g.sides.map((s, i) => {
        const likely = g.likely?.side === i ? g.likely.why : undefined,
          text = [s.above, (g.sides.length > 1 || s.text !== g.title) && s.text].filter(Boolean).join('\n')
        return (
          <div key={s.key} className="whSide" data-likely={(likely && likely !== 'later') || undefined}>
            <div>
              {known(s.clients).map((c) => (
                <Who key={c} c={c} />
              ))}
              <small className="whPath">
                {s.places.map((p) => (p.line ? `${p.file}:${p.line}` : p.file)).join(', ')}
                {s.version && ' ' + s.version}
              </small>
              {g.how && g.sides.length > 1 && (
                <Quick
                  icon={Check}
                  as={likely && likely !== 'later' ? 'main' : undefined}
                  name={t('sync.use')}
                  tip={t('sync.useAbout')}
                  disabled={ctx.working}
                  act={pick(s.key)}
                />
              )}
            </div>
            {text && (
              <Scroll>
                <p className="whText">{text}</p>
              </Scroll>
            )}
            {g.whole !== undefined && <small>{t('sync.whole', { count: g.whole })}</small>}
            {likely && <small>{t(`sync.likely_${likely}`)}</small>}
          </div>
        )
      })}
      <div className="whActs">
        {g.how && only && g.sides.length === 1 && (
          <Quick
            icon={Check}
            as={g.safe ? 'main' : undefined}
            name={name}
            tip={about}
            disabled={ctx.working}
            act={pick()}
          />
        )}
        <Quick
          icon={EqualNot}
          name={t('sync.leave')}
          tip={t('sync.leaveAbout')}
          disabled={ctx.working}
          act={() => ctx.send({ op: 'syncLeave', gap: g.id })}
        />
      </div>
    </Item>
  )
}
const Who = ({ c }: { c: Client }) => (
  <span title={names[c]}>
    <Logo index={clients.indexOf(c)} />
  </span>
)
