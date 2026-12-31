import { loadsOnDemand, type TeamMember } from '@fledgent/contracts'
import { Cable, ChevronRight, GraduationCap, X } from 'lucide-react'
import { useState } from 'react'
import { EditText } from '../../components/EditText'
import { useI18n } from '../../i18n/I18nProvider'
import { matches } from '../../lib/matches'
import { AddItem } from './AddItem'
import { catalogFor, lessons } from './catalog'
import { addKitItem, projectServers, projectSkills, rightLabel, type KitKind } from './kitItem'
import { lesson } from './model'
import { Find, FromProject, Part, type SectionProps } from './Part'
import { Rights, Server } from './Server'
import { SkillForm } from './SkillForm'

const longList = 12
/** So many names fit into the sentence about a closed part. */
const namedFirst = 2

function without<V>(from: Record<string, V>, id: string) {
  const { [id]: _, ...rest } = from
  return rest
}

/** The skills or the MCP servers of a member: its own, and which of the project it uses. */
export function Kit(props: SectionProps & { kind: KitKind; draft?: boolean }) {
  const { kind, ctx, m, update } = props
  const { t, fmt, locale } = useI18n()
  const { lessons: blurbs } = catalogFor(locale)
  const [writing, write] = useState(false),
    [query, search] = useState(''),
    [find, look] = useState('')
  const server = kind === 'servers'
  const part = m[kind]
  const base = m.base?.[kind]
  const routes = projectServers(ctx.a)
  const all = server ? new Map([...routes].map(([id, r]) => [id, r.description])) : projectSkills(ctx.a)
  const { texts, packages = {} } = m.skills
  const keys = m.servers.keys ?? {}
  const rest = [...all.keys()].filter((id) => !part.own.includes(id))
  const count = rest.filter((id) => !part.off.includes(id)).length
  const more = (server ? rest : [...new Set([...Object.keys(lessons), ...rest])]).filter(
    (id) => !part.own.includes(id),
  )
  const isThere = (id: string) => all.has(id) || !!(server ? keys[id] : texts[id] || packages[id])
  const missing = part.own.filter((id) => !isThere(id)).length
  const wordsOf = (id: string) => (server ? undefined : blurbs[id]) ?? all.get(id)

  type Selection = Partial<Pick<typeof part, 'project' | 'off'>>
  const change = (next: (now: typeof part) => Selection) =>
    void update((now) => ({ [kind]: { ...now[kind], ...next(now[kind]) } }))
  const flip = (id: string) =>
    change(({ off }) => ({ off: off.includes(id) ? off.filter((x) => x !== id) : [...off, id] }))
  const add = (id: string, body?: string) =>
    update((now) => {
      const text = body ?? (!server && Object.hasOwn(lessons, id) ? lesson(id) : '')
      return { [kind]: addKitItem(now, kind, id, text)[kind] }
    })
  /** What the project has as well would come back from there, so it is turned off. */
  const leave = (id: string) =>
    void update(({ skills, servers }) => {
      const { own, off } = server ? servers : skills
      const next = {
        own: own.filter((x) => x !== id),
        off: all.has(id) && !off.includes(id) ? [...off, id] : off,
      }
      if (server)
        return {
          servers: { ...servers, ...next, ...(servers.keys && { keys: without(servers.keys, id) }) },
        }
      return {
        skills: {
          ...skills,
          ...next,
          texts: without(skills.texts, id),
          ...(skills.packages && { packages: without(skills.packages, id) }),
        },
      }
    })

  function about() {
    const names = fmt.list([
      ...part.own.slice(0, namedFirst),
      ...(part.own.length > namedFirst
        ? [t('team.moreItems', { count: part.own.length - namedFirst })]
        : []),
      ...(part.project && count ? [t('team.projectCount', { count })] : []),
    ])
    const right = server && loadsOnDemand(ctx.a) && t(`team.${rightLabel[m.servers.right]}`)
    return (
      <>
        {[names || t('team.nothingYet'), right].filter(Boolean).join(' · ')}
        {!!missing && <span data-tone="ask">{' · ' + t('team.missing', { count: missing })}</span>}
      </>
    )
  }
  function own(id: string) {
    if (server) {
      const key = keys[id]
      const route = key ? ctx.a.freehand?.routes?.find((r) => r.key === key) : routes.get(id)
      return <Server {...props} key={key ?? id} id={id} own route={route} toggle={() => leave(id)} />
    }
    return (
      <Skill
        key={id}
        id={id}
        about={
          packages[id]
            ? t('team.privateItem')
            : texts[id] && texts[id] === lesson(id)
              ? blurbs[id]
              : texts[id]?.split('\n')[0] || all.get(id)
        }
        text={packages[id] ? undefined : texts[id]}
        save={(text) =>
          update(({ skills }) => ({ skills: { ...skills, texts: { ...skills.texts, [id]: text } } }))
        }
        remove={() => leave(id)}
      />
    )
  }
  const ofProject = (id: string) =>
    server ? (
      <Server {...props} key={id} id={id} route={routes.get(id)} toggle={() => flip(id)} />
    ) : (
      <label key={id} className="kitRow">
        <span className="col">
          <span className="mono cut">{id}</span>
          <small>{all.get(id)}</small>
        </span>
        <input type="checkbox" checked={!part.off.includes(id)} onChange={() => flip(id)} />
      </label>
    )
  return (
    <Part id={kind} name={t(`team.${kind}`)} icon={server ? Cable : GraduationCap} about={about()}>
      {server && (
        <Rights
          name={m.name}
          value={m.servers.right}
          change={(right) => void update(({ servers }) => ({ servers: { ...servers, right } }))}
        />
      )}
      {part.own.length > longList && <Find value={query} set={search} />}
      {part.own.filter((id) => matches(query, id, wordsOf(id))).map(own)}
      {writing ? (
        <SkillForm taken={part.own} add={(id, body) => add(id, body)} close={() => write(false)} />
      ) : (
        <AddItem
          name={t(server ? 'team.addServer' : 'team.addSkill')}
          items={more.map((id) => ({ id, about: wordsOf(id) }))}
          none={server && !routes.size ? t('team.toolsOff') : undefined}
          add={(id) => void add(id)}
          write={server ? undefined : () => write(true)}
          discover={props.draft ? undefined : () => ctx.go(server ? 'mcp' : 'skills')}
        />
      )}
      <FromProject
        of={t(`team.${kind}`)}
        on={part.project}
        change={(project) => change(() => ({ project }))}
        used={rest.length ? t('team.usedOf', { used: count, all: rest.length }) : t('team.nothingYet')}
      >
        {!!rest.length && (
          <>
            {rest.length > longList && <Find value={find} set={look} />}
            {rest.filter((id) => matches(find, id, all.get(id))).map(ofProject)}
          </>
        )}
      </FromProject>
      {base && JSON.stringify(part) !== JSON.stringify(base) && (
        <button
          type="button"
          className="link kitWord"
          onClick={() => void update({ [kind]: base } as Partial<TeamMember>)}
        >
          {t('team.reset')}
        </button>
      )}
    </Part>
  )
}

function Skill({
  id,
  about,
  text,
  save,
  remove,
}: {
  id: string
  about?: string
  /** What it says, where this member has a copy of its own. */
  text?: string
  save: (text: string) => Promise<boolean>
  remove: () => void
}) {
  const { t } = useI18n()
  const [open, show] = useState(false)
  const words = (
    <span className="col">
      <span className="mono cut">{id}</span>
      {!open && <small data-tone={about ? undefined : 'ask'}>{about ?? t('team.unavailable')}</small>}
    </span>
  )
  return (
    <div className="kitRow">
      {text ? (
        <button type="button" className="toolsOf" aria-expanded={open} onClick={() => show(!open)}>
          <ChevronRight />
          {words}
        </button>
      ) : (
        <span className="toolsOf">{words}</span>
      )}
      <button
        type="button"
        className="iconBtn small"
        aria-label={t('common.remove') + ' ' + id}
        data-tip={t('common.remove')}
        onClick={remove}
      >
        <X />
      </button>
      {text && open && (
        <div className="kitMore">
          <EditText value={text} label={id} styled lines max={4000} needed save={save} />
        </div>
      )}
    </div>
  )
}
