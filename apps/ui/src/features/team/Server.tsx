import type { Route, RouteTool, TeamMember } from '@fledgent/contracts'
import { ChevronRight, Eye, Hand, LockKeyhole, LockOpen, X } from 'lucide-react'
import { useState } from 'react'
import { Pick } from '../../components/Pick'
import { useI18n } from '../../i18n/I18nProvider'
import { listState, useAsk } from '../../lib/useAsk'
import { demo, teamRequest } from '../../services/api'
import { rightLabel } from './kitItem'
import type { SectionProps } from './Part'

type Level = TeamMember['servers']['right']
const levels = {
  look: { icon: Eye, about: 'reads' },
  ask: { icon: Hand, about: 'asks' },
  all: { icon: LockOpen, about: 'writes' },
} as const

/** What a member may do with its servers, or with one of them, as a sentence that can be changed. */
export function Rights({
  name,
  value,
  change,
}: {
  name: string
  value: Level
  change: (value: Level) => void
}) {
  const { t } = useI18n()
  const { icon: Icon, about } = levels[value]
  return (
    <Pick
      name="memberLine"
      label={t('team.askRight', { name })}
      chosen={value}
      choose={change}
      items={(['look', 'ask', 'all'] as const).map((id) => {
        const { icon: Mark, about } = levels[id]
        return { id, name: t(`team.${rightLabel[id]}`), about: t(`team.${about}`), mark: <Mark /> }
      })}
    >
      <Icon />
      <span className="col">
        <span>{t(`team.${rightLabel[value]}`)}</span>
        <small>{t(`team.${about}`)}</small>
      </span>
    </Pick>
  )
}

/** One MCP server: whether the member has it, what it may do there, and which tools are locked. */
export function Server({
  ctx,
  m,
  update,
  id,
  route,
  own,
  toggle,
}: SectionProps & {
  id: string
  route?: Route
  /** It is in the list of the member, not only in the project. */
  own?: boolean
  toggle: () => void
}) {
  const { t } = useI18n()
  const [opened, show] = useState(false)
  const { lists, ask } = useAsk(ctx)
  const { servers } = m
  const off = servers.off.includes(id)
  const right = servers.rights[id] ?? servers.right
  const key = servers.keys?.[id]
  const [personal, setPersonal] = useState<RouteTool[]>()
  const [loading, load] = useState(false)
  const [failed, fail] = useState(false)
  const tools = key ? personal : route?.tools
  const locks = servers.tools[id] ?? {}
  const there = !!route || !!key
  // What it may do is only said where it is not the same as for all of them.
  const about = !there
    ? t('team.unavailable')
    : off
      ? t('team.itemOff')
      : servers.rights[id]
        ? t(`team.${rightLabel[right]}`)
        : (route?.description ?? '')
  const open = opened && there && !off
  function inspect() {
    show(!opened)
    if (opened || tools) return
    if (!key) {
      if (route && !lists[route.key]?.asking) void ask(route.key)
      return
    }
    if (loading) return
    if (demo) return setPersonal(route?.tools ?? [])
    load(true)
    fail(false)
    void teamRequest<{ tools: RouteTool[] }>({ op: 'teamServerTools', id: ctx.a.id, member: m.id, key })
      .then(
        (data) => setPersonal(data.tools),
        () => fail(true),
      )
      .finally(() => load(false))
  }
  return (
    <div className="kitRow">
      <button
        type="button"
        className="toolsOf"
        aria-expanded={open}
        title={route?.description}
        disabled={off || !there}
        onClick={inspect}
      >
        <ChevronRight />
        <span className="col">
          <span className="mono cut">{id}</span>
          {!open && (
            <small className="cut" data-tone={there ? undefined : 'ask'}>
              {[key && t('team.privateItem'), about].filter(Boolean).join(' · ')}
            </small>
          )}
        </span>
      </button>
      {own ? (
        <button
          type="button"
          className="iconBtn small"
          aria-label={t('common.remove') + ' ' + id}
          data-tip={t('common.remove')}
          onClick={toggle}
        >
          <X />
        </button>
      ) : (
        <input aria-label={id} type="checkbox" checked={!off} onChange={toggle} />
      )}
      {open && (
        <div className="kitMore tools">
          <p>{[key && t('team.privateItem'), route?.description].filter(Boolean).join(' · ')}</p>
          <Rights
            name={m.name}
            value={right}
            change={(value) =>
              void update(({ servers: now }) => {
                const { [id]: _, ...rights } = now.rights
                // The same as for all of them is no choice of its own.
                return {
                  servers: {
                    ...now,
                    rights: value === now.right ? rights : { ...rights, [id]: value },
                  },
                }
              })
            }
          />
          {!tools && route && !key && <small>{t(listState(route, lists[route.key], ctx))}</small>}
          {loading && <small>{t('mcp.counting')}</small>}
          {failed && <small data-tone="ask">{t('mcp.noList')}</small>}
          {tools && <small>{t('team.toolCount', { count: tools.length })}</small>}
          {tools?.map((tool) => {
            const changes = tool.readOnlyHint !== true
            const blocked = changes && right === 'look'
            const locked = locks[tool.name] === false
            return (
              <label key={tool.name} title={tool.description}>
                <span className="mono">{tool.name}</span>
                <small>
                  {locked || blocked ? (
                    <>
                      <LockKeyhole />
                      {t('team.locked')}
                    </>
                  ) : changes ? (
                    t(right === 'ask' ? 'team.askFirst' : 'team.all')
                  ) : (
                    t('team.look')
                  )}
                </small>
                <input
                  type="checkbox"
                  disabled={blocked}
                  checked={!blocked && !locked}
                  onChange={() =>
                    void update(({ servers: now }) => {
                      const { [tool.name]: _, ...others } = now.tools[id] ?? {}
                      const next = locked ? others : { ...others, [tool.name]: false }
                      return { servers: { ...now, tools: { ...now.tools, [id]: next } } }
                    })
                  }
                />
              </label>
            )
          })}
        </div>
      )}
    </div>
  )
}
