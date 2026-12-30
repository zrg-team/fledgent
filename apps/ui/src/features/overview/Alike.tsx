import { clients, type Client, type Mismatch, type SyncLook, type SyncRule } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import {
  Cable,
  Check,
  ChevronDown,
  Equal,
  EqualNot,
  GraduationCap,
  ScrollText,
  Undo2,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { lacking, sumUp, type Settled, type Sum } from '../sync/model'
import { RuleSelect } from '../sync/RuleSelect'
import type { Shared } from './Board'
import { connected } from './model'
import { Item, Quick, Rest, Row, Scroll, someOf } from './parts'

const icons = { instructions: ScrollText, skills: GraduationCap, servers: Cable }
const most = 5
/** So many are solved with one request. */
const atOnce = 500

type Props = Pick<Shared, 'ctx' | 'folds'>

/**
 * Whether the clients know the same, and the button that makes them alike. Where a rule does that,
 * only what it would guess is asked, and everything that it has settled can be seen and changed.
 */
export function Alike({ ctx, folds, look, auto }: Props & { look?: SyncLook; auto: boolean }) {
  const { t } = useI18n()
  const own = connected(ctx.a)
  if (!look || !own.length) return null
  const sum = sumUp(look, ctx.a, own, auto),
    { open, settled, soon, stays, counts, safe } = sum,
    same = own.length > 1 ? t('sync.same') : t('sync.sameOne'),
    solved = settled.filter((x) => x.by === 'solve').length + soon.length,
    left = settled.length + soon.length - solved + stays.length
  if (!open.length && !solved && !left)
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
          <b className="cut">
            {open.length ? t(auto ? 'sync.asks' : 'sync.open', { count: open.length }) : same}
          </b>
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
            <small className="cut">
              {[solved && t('sync.settled', { count: solved }), left && t('sync.stays', { count: left })]
                .filter(Boolean)
                .join(' · ')}
            </small>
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
            act={() =>
              ctx.send({ op: 'syncSolve', picks: safe.slice(0, atOnce).map((gap) => ({ gap })) })
            }
          />
        )}
      </Row>
      {folds.isOpen('alike') && <Differences ctx={ctx} folds={folds} sum={sum} own={own} auto={auto} />}
    </div>
  )
}

function Differences({
  ctx,
  folds,
  sum,
  own,
  auto,
}: Props & { sum: Sum; own: Client[]; auto: boolean }) {
  const { t } = useI18n()
  const { open, settled, soon, stays, choice } = sum,
    shown = someOf(open, most, folds, 'alike', (g) => 'gap-' + g.id),
    more = open.length - shown.length,
    solved = settled.filter((x) => x.by === 'solve'),
    left = settled.filter((x) => x.by === 'leave')
  const gap = (g: Mismatch) => <Difference key={g.id} ctx={ctx} folds={folds} g={g} own={own} />
  return (
    <div className="nodeBody whBody">
      {/* Before the list, because that can have a hundred of them. */}
      {choice.length > 1 && <OneRule ctx={ctx} sum={sum} own={own} auto={auto} />}
      {open.length > 0 && <div className="nodeLines">{shown.map(gap)}</div>}
      {open.length > most && <Rest id="alike" folds={folds} more={more} />}
      <Fold id="settled" folds={folds} icon={<Check />} name="sync.settled" list={solved} of={soon}>
        <Scroll>
          {soon.length > 0 && <p>{t('sync.soon', { count: soon.length })}</p>}
          {soon.map(gap)}
          {solved.map((x) => (
            <Back key={x.id} ctx={ctx} folds={folds} x={x} own={own} />
          ))}
        </Scroll>
        {solved.length > 1 && (
          <div className="whActs">
            <Quick
              icon={Undo2}
              name={t('sync.allBack')}
              disabled={ctx.working}
              act={() => ctx.send({ op: 'syncUndo', gaps: solved.slice(0, atOnce).map((x) => x.id) })}
            />
          </div>
        )}
      </Fold>
      <Fold id="stays" folds={folds} icon={<EqualNot />} name="sync.stays" list={left} of={stays}>
        <Scroll>
          {left.map((x) => (
            <Back key={x.id} ctx={ctx} folds={folds} x={x} own={own} />
          ))}
          {stays.map(gap)}
        </Scroll>
      </Fold>
    </div>
  )
}

/** One line for all that nobody has to look at. A click shows them. */
function Fold({
  id,
  folds,
  icon,
  name,
  list,
  of,
  children,
}: Pick<Props, 'folds'> & {
  id: string
  icon: ReactNode
  name: 'sync.settled' | 'sync.stays'
  list: unknown[]
  of: unknown[]
  children: ReactNode
}) {
  const { t } = useI18n()
  const count = list.length + of.length,
    isOpen = folds.isOpen('in-' + id)
  if (!count) return null
  return (
    <div className="nodeLines">
      <button
        type="button"
        className="nodeLine"
        aria-expanded={isOpen}
        onClick={() => folds.toggle('in-' + id)}
      >
        {icon}
        <span>{t(name, { count })}</span>
        <ChevronDown className="whSign" />
      </button>
      {isOpen && children}
    </div>
  )
}

/** One rule for everything where nothing shows the right side. Nobody decides a hundred one by one. */
function OneRule({
  ctx,
  sum: { safe, choice },
  own,
  auto,
}: {
  ctx: Ctx
  sum: Sum
  own: Client[]
  auto: boolean
}) {
  const { t } = useI18n()
  const kept = ctx.a.sync?.rule ?? 'newer'
  // They were changed at the same moment, so asking for the newer one says nothing about them.
  const [rule, choose] = useState<SyncRule>(auto && kept === 'newer' ? 'most' : kept)
  /** Only these. What stays as it is on purpose is no part of the question. */
  const picks = choice.slice(0, atOnce).map((g) => ({
    gap: g.id,
    side: g.sides[g.by?.[rule] ?? g.likely?.side ?? 0]?.key,
  }))
  return (
    <div className="whAdd whRule">
      <small>{t(auto ? 'sync.restAuto' : 'sync.rest', { count: choice.length })}</small>
      <div className="whActs">
        <RuleSelect rule={rule} own={own} choose={choose} />
        <Quick
          icon={Check}
          as="main"
          name={t('sync.solve', { count: auto ? picks.length : safe.length + choice.length })}
          tip={t('sync.solveAbout')}
          disabled={ctx.working}
          act={() => ctx.send(auto ? { op: 'syncSolve', picks } : { op: 'syncSolve', rest: rule })}
        />
      </div>
    </div>
  )
}

/** Something that is settled: which version counts, the others to change that, and the way back. */
function Back({ ctx, folds, x, own }: Props & { x: Settled; own: Client[] }) {
  const { t } = useI18n()
  const back = {
    icon: Undo2,
    name: t('sync.back'),
    disabled: ctx.working,
    act: () =>
      x.by === 'solve'
        ? ctx.send({ op: 'syncUndo', gaps: [x.id] })
        : ctx.send({ op: 'syncLeave', gap: x.id, back: true }),
  }
  if (x.gap)
    return (
      <Difference
        ctx={ctx}
        folds={folds}
        g={x.gap}
        own={own}
        inUse={x.alike ? x.side : undefined}
        back={<Quick {...back} />}
      />
    )
  const Icon = icons[x.area]
  return (
    <div className="nodeLine isFact" title={x.title}>
      <Icon />
      <span>
        <span className="cut">{x.title}</span>
        <small className="cut">{t(x.alike ? 'sync.solved' : 'sync.left')}</small>
      </span>
      <Quick {...back} plain />
    </div>
  )
}

/** What one client has and another one does not, each version of it, and which one counts. */
function Difference({
  ctx,
  folds,
  g,
  own,
  inUse,
  back,
}: Props & {
  g: Mismatch
  own: Client[]
  /** The side that counts, when it is settled already. */
  inUse?: string
  /** Takes that back. */
  back?: ReactNode
}) {
  const { t, fmt } = useI18n()
  // Another client is only named when nobody else has it.
  const known = (all: Client[]) =>
      all.some((c) => own.includes(c)) ? all.filter((c) => own.includes(c)) : all,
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
        back && !inUse
          ? t('sync.left')
          : back
            ? t(g.sides.length > 1 ? 'sync.picked' : 'sync.solved', {
                clients: list(g.sides.find((s) => s.key === inUse)?.clients ?? []),
              })
            : g.state === 'differs'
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
          text = [s.above, (g.sides.length > 1 || s.text !== g.title) && s.text]
            .filter(Boolean)
            .join('\n')
        return (
          <div
            key={s.key}
            className="whSide"
            data-likely={(back ? s.key === inUse : likely && likely !== 'later') || undefined}
          >
            <div>
              {known(s.clients).map((c) => (
                <Who key={c} c={c} />
              ))}
              <small className="whPath">
                {s.places.map((p) => (p.line ? `${p.file}:${p.line}` : p.file)).join(', ')}
                {s.version && ' ' + s.version}
              </small>
              {back && s.key === inUse && g.sides.length > 1 && (
                <small className="whUsed">
                  <Check />
                  {t('sync.inUse')}
                </small>
              )}
              {g.how && g.sides.length > 1 && !(back && s.key === inUse) && (
                <Quick
                  icon={Check}
                  as={!back && likely && likely !== 'later' ? 'main' : undefined}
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
        {!back && g.how && only && g.sides.length === 1 && (
          <Quick
            icon={Check}
            as={g.safe ? 'main' : undefined}
            name={name}
            tip={about}
            disabled={ctx.working}
            act={pick()}
          />
        )}
        {back ?? (
          <Quick
            icon={EqualNot}
            name={t('sync.leave')}
            tip={t('sync.leaveAbout')}
            disabled={ctx.working}
            act={() => ctx.send({ op: 'syncLeave', gap: g.id })}
          />
        )}
      </div>
    </Item>
  )
}
const Who = ({ c }: { c: Client }) => (
  <span title={names[c]}>
    <Logo index={clients.indexOf(c)} />
  </span>
)
