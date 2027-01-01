import type { AgentTerminal, Result, ResultSession } from '@fledgent/contracts'
import { AppError } from '@fledgent/i18n'
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { Ctx } from '../../app/context'
import { Splitter } from '../../components/Splitter'
import { useI18n } from '../../i18n/I18nProvider'
import { findFile, type Hit } from '../../lib/names'
import { useSettled } from '../../lib/useSettled'
import { files as project, preview } from '../../services/api'
import { canShow } from '../preview/model'
import { SessionResults } from '../preview/SessionResults'
import { useResults } from '../preview/useResults'
import { Files } from './files'
import { focusTerminal } from './focus'

/** The session on the page, as far as its results need to know it. */
export type Maker = {
  /** The project it works in. Without one there is no folder to look into. */
  agent?: string | null
  session?: ResultSession
  working: boolean
  /** The terminal of the app that it runs in. Requests can go there. */
  terminal?: AgentTerminal
}
/** The button for the results in the header of a session. */
export type Made = { count: number; open: boolean; toggle: () => void }

/** Who only passes a session on the way to another one does not have its whole log read. */
const passing = 700

/** Lasts while the app is open, so that the page comes back the way it was left. */
let kept: { open: boolean; width?: number } = { open: false }

/** Whether the results stand beside the session. They stay there for the next one. */
export function useBeside() {
  const [state, set] = useState(kept)
  // A click in the grid can choose a file before the single-session panel mounts.
  const [picked, pick] = useState<{ of: string; path?: string; line?: number; file?: Result }>()
  return {
    ...state,
    picked,
    pick,
    change: useCallback((next: Partial<typeof kept>) => set((kept = { ...kept, ...next })), []),
  }
}

/**
 * A session and, to its right, what it has made: a list, and each file with a click. The terminal
 * gets narrower for it, so nothing is covered.
 */
export function Beside({
  ctx,
  of,
  state,
  enlarge,
  children,
}: {
  ctx: Ctx
  of: Maker
  state: ReturnType<typeof useBeside>
  /** In the grid a click brings this session into the single-session view. */
  enlarge?: () => void
  children: (made?: Made, enlarge?: () => void) => ReactNode
}) {
  const { agent, session, working, terminal } = of
  const { width, change, picked, pick } = state
  const { locale } = useI18n()
  const a = ctx.db.agents.find((x) => x.id === agent)
  const open = !enlarge && state.open && !!a,
    name = terminal?.id ?? [agent, session?.client, session?.key].join()
  const stays = useSettled(name, passing)
  const now = useResults(!enlarge && session && (open || stays) ? a?.id : undefined, working, {
    session,
    follow: open || working,
  })
  const files = now.results?.files
  const request = useRef(0)
  useEffect(
    () => () => {
      request.current++
    },
    [name, open, picked],
  )
  const external = useCallback(
    ({ path, generated }: Result) => {
      if (agent) void preview.show(agent, path, 'program', locale, generated).catch(ctx.fail)
    },
    [agent, locale, ctx.fail],
  )
  const links = useMemo(() => {
    async function open(hit: Hit, outside: boolean) {
      if (!a) return
      const mine = ++request.current
      try {
        let file = files?.find((x) => x.path === hit.path)
        if (hit.image !== undefined && session) {
          // A picture often appears while the list still describes the previous turn.
          const fresh = (await preview.list(a.id, session)).files
          const image = hit.image
          if (typeof image === 'number') file = fresh.filter((x) => x.generated)[image]
          else {
            const path = findFile(fresh, image, a.root)?.path
            file = fresh.find((x) => x.generated && x.path === path)
          }
          if (!file) throw new AppError('resultGone')
        } else if (hit.path && !file) {
          // Resolve only on click. A referenced file need not have been changed by this session.
          const { path, kind, at, size, external } = await project.open(a.id, hit.path)
          if (!path) throw new AppError('resultGone')
          file = { path, kind, at, size, external }
        }
        if (mine !== request.current) return
        if (file?.external && (outside || !canShow(file))) return external(file)
        pick({ of: name, path: file?.path, line: hit.line, file })
        enlarge?.()
        change({ open: true })
      } catch (error) {
        if (mine === request.current) ctx.fail(error)
      }
    }
    return {
      find: (text: string, image?: number) =>
        a &&
        (image !== undefined && session
          ? { image }
          : findFile(files ?? [], text, a.root, { session: session?.key })),
      open,
    }
  }, [files, name, change, a, external, session?.key, session?.client, enlarge, pick, ctx.fail])
  function close() {
    change({ open: false })
    pick(undefined)
    focusTerminal()
  }
  const made: Made | undefined = a && {
    count: (files?.length ?? 0) + (now.results?.more ?? 0),
    open,
    toggle: open ? close : () => links.open({}, false),
  }
  if (enlarge) return <Files value={links}>{children(made, enlarge)}</Files>
  return (
    <Files value={links}>
      <div className="tmBeside" data-open={open}>
        {children(made)}
        {open && (
          <div
            className="tmMade"
            style={width ? ({ '--made': width + 'px' } as CSSProperties) : undefined}
          >
            <Splitter resize={(width) => change({ width })} />
            <SessionResults
              key={name}
              ctx={{ ...ctx, a }}
              terminal={terminal}
              session={session}
              now={now}
              external={external}
              picked={picked?.of === name ? picked : undefined}
              pick={(hit) => pick(hit && { ...hit, of: name })}
              close={close}
            />
          </div>
        )}
      </div>
    </Files>
  )
}
