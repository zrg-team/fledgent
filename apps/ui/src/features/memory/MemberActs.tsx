import type { MemoryFull, TeamMember } from '@fledgent/contracts'
import { ListPlus, Lock, Share2 } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { mostRules } from '../team/Instructions'
import { Menu } from '../team/Menu'
import { notesFor, saveTeam, teamOf, useTeam } from '../team/store'
import { reread } from './store'
import { useSharing } from './useSharing'

/** What can be done with a note that only one member has, besides what any memory can do. */
export function MemberActs({
  ctx,
  full,
  busy,
  act,
}: {
  ctx: Ctx
  full: MemoryFull
  busy: boolean
  /** Does it, says what went wrong, and opens what it has become. */
  act: (what: () => Promise<{ id: string | null }>) => Promise<boolean>
}) {
  const { t } = useI18n()
  const { a } = ctx,
    sharing = useSharing(ctx),
    { members } = useTeam(a.id)
  const card = full.card!,
    text = full.text.trim(),
    who = card.member!,
    m = members.find((x) => x.id === who)
  async function share() {
    const { notes, token } = await notesFor(a.id, who, { op: 'share', id: card.id, seen: full.seen })
    reread()
    ctx.flash({
      id: a.id,
      say: (t) => t('memory.shared'),
      undo: token
        ? () => void notesFor(a.id, who, { op: 'undo', token }).then(reread).catch(ctx.fail)
        : undefined,
    })
    return { id: notes.find((n) => !n.own && n.text.trim() === text)?.id ?? null }
  }
  /** Changes the member itself, and says so, because nothing of that is on this page. */
  async function change(edit: (m: TeamMember) => TeamMember) {
    const put = (next: (m: TeamMember) => TeamMember) =>
      saveTeam(
        a.id,
        teamOf(a.id).members.map((x) => (x.id === who ? next(x) : x)),
      )
    await put(edit)
    ctx.flash({
      id: a.id,
      say: (t) => t('memory.memberChanged', { name: m!.name }),
      undo: () => void put(() => m!).catch(ctx.fail),
    })
    return { id: null }
  }
  const tools = !m
    ? []
    : (a.freehand?.routes ?? [])
        .filter(
          (r) =>
            r.enabled &&
            (m.servers.project || m.servers.own.includes(r.name)) &&
            !m.servers.off.includes(r.name),
        )
        .flatMap((r) => r.tools?.map((tool) => ({ server: r.name, tool: tool.name })) ?? [])
  const nameOf = ({ server, tool }: (typeof tools)[number]) => server + ' / ' + tool
  function lock(chosen: string) {
    const found = tools.find((x) => nameOf(x) === chosen)
    if (!found) return
    const { server, tool } = found
    void act(() =>
      change(({ servers, ...rest }) => ({
        ...rest,
        servers: {
          ...servers,
          tools: { ...servers.tools, [server]: { ...servers.tools[server], [tool]: false } },
        },
      })),
    )
  }
  return (
    <>
      <button
        className="btn"
        disabled={busy || !sharing.on}
        data-tip={sharing.on ? undefined : t('team.shareOff')}
        onClick={() => void act(share)}
      >
        <Share2 />
        {t('team.share')}
      </button>
      {m && (
        <Menu
          label={t('projects.more', { name: card.title })}
          items={[
            {
              icon: ListPlus,
              name: t('team.makeRule'),
              disabled: busy || m.always.length >= mostRules || text.length > 160,
              run: () =>
                void act(() =>
                  change((now) => ({ ...now, always: [...now.always, text.replace(/\s+/g, ' ')] })),
                ),
            },
            {
              icon: Lock,
              name: t('team.lock'),
              disabled: busy || !tools.length,
              list: { items: tools.map((x) => ({ id: nameOf(x) })), pick: lock },
            },
          ]}
        />
      )}
    </>
  )
}
