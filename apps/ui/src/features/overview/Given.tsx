import {
  clients,
  maxInstructions,
  type GuideFile,
  type Guides,
  type Route,
  type View,
} from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import {
  Blocks,
  Check,
  ChevronDown,
  Copy,
  FileText,
  GitBranch,
  PencilLine,
  Plus,
  Trash2,
  TriangleAlert,
  Wrench,
  X,
} from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Grade } from '../../components/Grade'
import { Logo } from '../../components/Logo'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { clientOf, names } from '../../lib/clients'
import { adviceText, byUse, folderSkills, kitOf, suggested, tokensOf } from '../../lib/kit'
import { part } from '../../lib/part'
import { serverIcon, toolIcon } from '../../lib/servers'
import { inUse } from '../../lib/ways'
import { appName, isProblem, repair, skillTitle, standing, toolOf } from '../apps/model'
import { useFeatures } from '../features/useFeatures'
import { readers, shortName, usualNames, whyNot, without } from '../guides/model'
import { itemAbout, itemTitle, libraryItems, type Item as Server } from '../mcp/items'
import { isOwn } from '../mcp/standing'
import type { Shared } from './Board'
import { connected } from './model'
import { Item, Quick, Remove, Rest, Scroll, someOf } from './parts'

const most = 5

/** Every text that sessions start with, and which clients read it. The own one is written right here. */
export function GuideRows({ ctx, guides, folds }: Shared & { guides?: Guides }) {
  const { t, fmt } = useI18n()
  const lost = guides ? without(ctx.a, guides).filter((c) => connected(ctx.a).includes(c)) : []
  return (
    <div className="nodeBody whBody">
      <div className="nodeLines">
        <Item
          id="own"
          folds={folds}
          icon={<PencilLine />}
          name={t('overview.yourOwn')}
          note={!folds.isOpen('in-own') && (ctx.a.policy.instructions || t('guides.ownEmpty'))}
        >
          <OwnText ctx={ctx} done={() => folds.toggle('in-own')} />
        </Item>
        {guides?.files.map((f) => {
          const who = readers(f)
          return (
            <Item
              key={f.path}
              id={'guide-' + f.path}
              folds={folds}
              icon={<FileText />}
              name={shortName(f, t)}
              title={f.path}
              end={who.map((c) => (
                <span key={c} title={names[c]}>
                  <Logo index={clients.indexOf(c)} />
                </span>
              ))}
            >
              <small className="whPath">{f.path}</small>
              {f.text && (
                <Scroll>
                  <p className="whText">{f.text}</p>
                </Scroll>
              )}
              <Readers a={ctx.a} f={f} />
              <div className="whActs">
                <Quick icon={Copy} name={t('overview.copyPath')} act={async () => ctx.copy(f.path)} />
              </div>
            </Item>
          )
        })}
      </div>
      {guides ? (
        lost.length > 0 && (
          <small>
            {guides.files.some((f) => f.scope === 'project')
              ? t('guides.without', { clients: lost.map((c) => names[c]).join(', ') })
              : t('guides.none', { files: fmt.list(usualNames, 'or') })}
          </small>
        )
      ) : (
        <small>{t('common.reading')}</small>
      )}
    </div>
  )
}
/** Who reads a file, and why the other clients of the project do not. */
function Readers({ a, f }: { a: View; f: GuideFile }) {
  const { t } = useI18n()
  return (
    <div className="nodeLines whReaders">
      {clients
        .filter((c) => f.clients.includes(c) || connected(a).includes(c))
        .map((c) => {
          const reads = f.clients.includes(c)
          return (
            <div key={c} className="nodeLine isFact" data-less={!reads || undefined}>
              <Logo index={clients.indexOf(c)} />
              <span>
                <span className="cut">{names[c]}</span>
                <small>
                  {!reads
                    ? whyNot(f, c, t)
                    : f.by
                      ? t('guides.imported', { file: f.by })
                      : t('guides.reads')}
                </small>
              </span>
            </div>
          )
        })}
    </div>
  )
}
function OwnText({ ctx, done }: { ctx: Ctx; done: () => void }) {
  const { t } = useI18n()
  const saved = ctx.a.policy.instructions ?? ''
  const [text, write] = useState(saved)
  return (
    <>
      <textarea
        autoFocus
        rows={5}
        maxLength={maxInstructions}
        aria-label={t('guides.ownLabel')}
        placeholder={t('guides.ownHint')}
        value={text}
        onChange={(e) => write(e.target.value)}
      />
      <small>{t('guides.ownLabel')}</small>
      <div className="whActs">
        <Quick
          icon={Check}
          as="main"
          name={t('common.save')}
          disabled={text.trim() === saved}
          act={async () => {
            const worked = await ctx.send({ op: 'instructions', text: text.trim() })
            if (worked) done()
            return worked
          }}
        />
        <Quick icon={X} name={t('common.cancel')} act={done} />
      </div>
    </>
  )
}

const EnableServer = part(() => import('../mcp/EnableServer').then((m) => m.EnableServer))
const AddPreset = part(() => import('../mcp/EnableServer').then((m) => m.AddPreset))

/** A server with its switch. */
function OnOff({
  ctx,
  r,
  about,
  asks,
  review,
}: {
  ctx: Ctx
  r: Route
  about?: string
  asks?: string
  review: (id: string) => void
}) {
  const Icon = serverIcon(r),
    used = inUse(ctx.a, r)
  return (
    <label className="nodeLine whOnOff" title={r.description}>
      <Icon />
      <span>
        <span className="cut">{r.name}</span>
        {asks ? <small data-asks>{asks}</small> : about && <small className="cut">{about}</small>}
      </span>
      <Toggle
        label={r.name}
        on={used}
        flip={() => {
          if (used || isOwn(ctx.a, r)) {
            review('')
            return void ctx.send(
              isOwn(ctx.a, r)
                ? { op: 'serverUse', key: r.key, used: !used }
                : { op: 'route', key: r.key, enabled: false },
            )
          }
          review(r.key)
        }}
      />
    </label>
  )
}
/** The servers that sessions can use, and all others to choose from. */
export function ServerRows({ ctx, folds }: Shared) {
  const { t } = useI18n()
  const { a, go } = ctx
  const routes = a.freehand?.routes ?? []
  // One that is switched off here stays in its place until the node is closed.
  const [had] = useState(() => new Set(routes.filter((r) => inUse(a, r)).map((r) => r.key)))
  const [choice, review] = useState<string>()
  const route = choice && routes.find((r) => r.key === choice && !r.enabled && !r.issue)
  const preset =
    choice && !route && libraryItems(routes).find((x) => x.id === choice && !x.route)?.preset
  const clear = () => review(undefined)
  const list = routes.filter((r) => inUse(a, r) || had.has(r.key)),
    choosing = !list.length || folds.isOpen('in-servers')
  return (
    <div className="nodeBody whBody">
      <div className="nodeLines">
        {list.map((r) => (
          <OnOff
            review={review}
            key={r.key}
            ctx={ctx}
            r={r}
            asks={r.issue && translateText(r.issue, t)}
            about={r.enabled ? undefined : t('mcp.result_own', { client: clientOf(r) })}
          />
        ))}
        {list.length > 0 && (
          <button
            type="button"
            className="nodeLine isDo"
            aria-expanded={choosing}
            onClick={() => folds.toggle('in-servers')}
          >
            <Plus />
            <span>{t('map.chooseServers')}</span>
            <ChevronDown className="whSign" />
          </button>
        )}
      </div>
      {route || preset ? (
        <div className="whAdd" key={choice}>
          <div className="between">
            <b className="cut">{route ? route.name : preset && preset.title}</b>
            <Quick icon={X} plain name={t('common.close')} act={clear} />
          </div>
          {route ? (
            <EnableServer ctx={ctx} r={route} />
          ) : (
            preset && <AddPreset ctx={ctx} preset={preset} compact added={clear} />
          )}
        </div>
      ) : (
        choosing && <Servers ctx={ctx} review={review} skip={new Set(list.map((r) => r.key))} />
      )}
      <Rest id="mcp" folds={folds} page={t('app.page_mcp')} go={() => go('mcp')} />
    </div>
  )
}
/** One that asks for a folder, or that a repo brings along, has to be looked at on its page first. */
const oneClick = ({ route, preset }: Server) =>
  route ? !route.projectFile && !route.issue : !!preset && !('folder' in preset && preset.folder)
function Servers({
  ctx,
  skip,
  review,
}: {
  ctx: Ctx
  skip: ReadonlySet<string>
  review: (id: string) => void
}) {
  const { t } = useI18n()
  const [words, search] = useState('')
  const all = libraryItems(ctx.a.freehand?.routes ?? []).filter(
      (x) => oneClick(x) && !(x.route && skip.has(x.route.key)),
    ),
    wanted = words.trim().toLowerCase(),
    found = all.filter((x) => (itemTitle(x, t) + ' ' + itemAbout(x, t)).toLowerCase().includes(wanted))
  return (
    <div className="whAdd">
      <input
        autoFocus
        type="search"
        aria-label={t('mcp.search')}
        placeholder={t('mcp.search')}
        value={words}
        onChange={(e) => search(e.target.value)}
      />
      <Scroll>
        {found.map((x) => {
          const about = itemAbout(x, t)
          if (x.route) return <OnOff review={review} key={x.id} ctx={ctx} r={x.route} about={about} />
          const Icon = toolIcon({ preset: x.id }) ?? Wrench
          return (
            <div key={x.id} className="nodeLine isFact" title={about}>
              <Icon />
              <span>
                <span className="cut">{itemTitle(x, t)}</span>
                <small className="cut">{about}</small>
              </span>
              <Quick icon={Plus} name={t('way.add')} act={() => review(x.id)} />
            </div>
          )
        })}
      </Scroll>
    </div>
  )
}

/** The skills that sessions use most. What nobody uses can go, several at once. */
export function KitRows({ ctx, folds }: Shared) {
  const { t, fmt } = useI18n()
  const { a, go, send } = ctx
  const kit = kitOf(a),
    all = folderSkills(kit).sort(byUse),
    waste = suggested(kit),
    shown = someOf(all, most, folds, 'kit', (s) => 'kit-' + s.id)
  return (
    <div className="nodeBody whBody">
      {waste.length > 0 && folds.isOpen('in-clean') && <CleanUp ctx={ctx} />}
      <div className="nodeLines">
        {shown.map((s) => (
          <Item
            key={s.id}
            id={'kit-' + s.id}
            folds={folds}
            icon={<Grade grade={s.grade} score={s.score} />}
            name={s.name}
            title={s.description}
            end={s.use?.here ? '×' + fmt.number(s.use.here) : undefined}
          >
            <p>{s.description}</p>
            <small>
              {adviceText(t, s, kit.days)} {t('skills.costValue', { count: s.tokens })}
            </small>
            <div className="whActs">
              <Remove name={t('common.remove')} act={() => send({ op: 'removeSkills', ids: [s.id] })} />
            </div>
          </Item>
        ))}
      </div>
      <Rest
        id="kit"
        folds={folds}
        more={all.length - shown.length}
        page={t('app.page_skills')}
        go={() => go('skills')}
      />
    </div>
  )
}
function CleanUp({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const kit = kitOf(ctx.a),
    list = suggested(kit)
  // Folders of other projects can depend on the others, so the user picks those.
  const [chosen, choose] = useState<ReadonlySet<string>>(
    () => new Set(list.filter((s) => s.scope !== 'user').map((s) => s.id)),
  )
  const picked = list.filter((s) => chosen.has(s.id))
  function turn(id: string) {
    const next = new Set(chosen)
    if (!next.delete(id)) next.add(id)
    choose(next)
  }
  return (
    <div className="whAdd isAsking">
      {list.map((s) => (
        <label key={s.id} className="nodeLine whTick">
          <input type="checkbox" checked={chosen.has(s.id)} onChange={() => turn(s.id)} />
          <span>
            <span className="cut">{s.name}</span>
            <small className="cut">{adviceText(t, s, kit.days)}</small>
          </span>
          <em>{t(`skills.scope_${s.scope}`)}</em>
        </label>
      ))}
      <div className="whActs">
        <Quick
          icon={Trash2}
          as="asks"
          name={t('skills.cleanRemove', { count: picked.length })}
          disabled={!picked.length}
          act={() => ctx.send({ op: 'removeSkills', ids: picked.map((s) => s.id) })}
        />
        <small>{picked.length > 0 && t('skills.cleanSaves', { tokens: tokensOf(picked) })}</small>
      </div>
      <small>{t('overview.cleanBack')}</small>
    </div>
  )
}

export function AppRows({ ctx, folds }: Shared) {
  const { t } = useI18n()
  const { a, go } = ctx
  return (
    <div className="nodeBody whBody">
      <div className="nodeLines">
        {(a.policy.apps ?? []).map((x) => {
          const parts = standing(a, x).filter((p) => p.state !== 'out'),
            problems = parts.filter(isProblem).length
          return (
            <Item
              key={x.id}
              id={'app-' + x.id}
              folds={folds}
              icon={<Blocks />}
              name={appName(x.id, t)}
              asks={problems > 0}
              end={
                problems
                  ? t('apps.problems', { count: problems })
                  : t('apps.partCount', { count: parts.length })
              }
            >
              {parts.map((p) => (
                <div
                  key={p.kind + p.id}
                  className="nodeLine isFact"
                  data-asks={isProblem(p) || undefined}
                >
                  {isProblem(p) ? <TriangleAlert /> : <Check />}
                  <span className="cut">
                    {p.kind === 'skill' ? skillTitle(p.id) : toolOf(p.id, t).title}
                  </span>
                  <em>{t(p.state === 'missed' ? 'apps.state_missed' : `apps.state_${p.state}`)}</em>
                </div>
              ))}
              {problems > 0 && (
                <div className="whActs">
                  <Quick
                    icon={Wrench}
                    as="asks"
                    name={t('apps.fix')}
                    disabled={ctx.working}
                    act={async () => !(await ctx.setUp(repair(a, x)))}
                  />
                </div>
              )}
            </Item>
          )
        })}
      </div>
      <Rest id="apps" folds={folds} page={t('app.page_agentApps')} go={() => go('agentApps')} />
    </div>
  )
}

export function CliRows({ ctx }: Shared) {
  return (
    <div className="nodeBody whBody">
      <div className="refList">
        {ctx.a.freehand?.commands?.map((x) => (
          <code key={x}>{x}</code>
        ))}
      </div>
    </div>
  )
}

/** The folder with its branch, and the other places that sessions work in. */
export function PlaceRows({ ctx: { a }, whole: { branches, runs } }: Shared) {
  const { t } = useI18n()
  const here = (tree: string) => runs?.filter((r) => (r.tree ?? '') === tree).length ?? 0
  return (
    <div className="nodeBody whBody">
      <small className="whPath">{a.root}</small>
      <div className="nodeLines">
        {branches?.map(({ id, branch }) => (
          <div key={id} className="nodeLine isFact">
            <GitBranch />
            <span className="cut">{branch ?? (id || a.root)}</span>
            {here(id) > 0 && <em>{t('running.sessionsHere', { count: here(id) })}</em>}
          </div>
        ))}
      </div>
    </div>
  )
}

/** The optional parts of the project, each with its switch. */
export function FeatureRows({ ctx, folds }: Shared) {
  const { t } = useI18n()
  return (
    <div className="nodeBody whBody">
      {useFeatures(ctx).map(({ id, icon: Icon, name, brief, on, busy, problem, set }) => (
        <label key={id} className="nodeLine whFeature" data-on={on || undefined}>
          <Icon />
          <span>
            {name}
            <small data-asks={!!problem || undefined}>{problem || brief}</small>
          </span>
          <Toggle
            label={name}
            on={!!on}
            disabled={busy || (on === undefined && !problem)}
            flip={() => set(!on)}
          />
        </label>
      ))}
      <Rest id="features" folds={folds} page={t('app.page_features')} go={() => ctx.go('features')} />
    </div>
  )
}
