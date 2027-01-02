import { projectHost } from '../../services/host'
import {
  Blocks,
  Ellipsis,
  Flag,
  FolderOpen,
  Palette,
  Play,
  Plus,
  SquareTerminal,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import { type CSSProperties, type PointerEvent, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { ClientLogo } from '../../components/ClientLogo'
import { Popover } from '../../components/Popover'
import { Signal } from '../../components/Signal'
import { useI18n } from '../../i18n/I18nProvider'
import { roughly } from '../../lib/elapsed'
import { fetchKept } from '../../lib/kept/kept'
import { useMoment } from '../../lib/useSecond'
import { preview } from '../../services/api'
import { AgentAvatar, useAgentColor } from '../agents/AgentAvatars'
import { appName } from '../apps/model'
import { useSetups } from '../setup/store'
import { isOver, seenIn, showSeen, type Seen } from '../terminals/seen'
import type { Card } from './card'

const learning = {
  on: 'app.learningOn',
  waiting: 'app.learningWaiting',
  off: 'app.learningOff',
} as const

/** A soft light follows the pointer over the card. */
function shine(e: PointerEvent<HTMLElement>) {
  const el = e.currentTarget,
    box = el.getBoundingClientRect()
  el.style.setProperty('--x', e.clientX - box.x + 'px')
  el.style.setProperty('--y', e.clientY - box.y + 'px')
}

/** One agent at a glance: what it does right now, what it has learned and what waits for the user. */
export function ProjectCard({
  ctx,
  a,
  remove,
}: {
  ctx: Ctx
  a: Card
  /** Absent while the project is only known from the last time. */
  remove?: () => void
}) {
  const { t, fmt } = useI18n()
  const setups = useSetups()
  const { waiting, sessions } = a,
    known = sessions !== undefined,
    uses = a.apps.map((id) => appName(id, t)).join(', ')
  const now = seenIn(ctx, a.id).find((x) => !isOver(x.mood)),
    looking = !ctx.terminals.ready || !ctx.outside.ready
  return (
    <article
      className="card project"
      style={{ '--c': useAgentColor(a.id) } as CSSProperties}
      onPointerEnter={() => fetchKept(a.id)}
      onPointerMove={shine}
    >
      {/* It lies below everything else, so the whole card opens the project. */}
      <button
        className="projectOpen"
        aria-label={t('projects.openNamed', { name: a.name })}
        onClick={() => ctx.openProject(a.id)}
      />
      <div className="projectHead">
        <span className="projectPlate">
          <AgentAvatar id={a.id} />
        </span>
        <span>
          <b className="cut">{a.name}</b>
          <small className="cut" title={a.root}>
            {a.root}
          </small>
        </span>
        {remove && <More ctx={ctx} a={a} remove={remove} />}
      </div>
      {a.gone ? (
        <p className="projectNow" data-s="gone">
          <TriangleAlert />
          <b>{t('projects.folderGone')}</b>
        </p>
      ) : now ? (
        <Now x={now} open={() => showSeen(ctx, now)} />
      ) : setups.left(a.id) ? (
        <button className="projectNow" data-s="waiting" onClick={() => ctx.finishSetup(a.id)}>
          <Flag />
          <b className="cut">{t('setup.unfinished')}</b>
          <span>{t('setup.goOn')}</span>
        </button>
      ) : looking ? (
        <p className="projectNow" aria-busy="true">
          <i className="bone" />
        </p>
      ) : (
        <button
          className="projectNow"
          disabled={!!projectHost?.runUnavailable}
          data-s="none"
          onClick={() => ctx.run(a.id)}
        >
          <Plus />
          <b>{t('projects.startSession')}</b>
        </button>
      )}
      <dl>
        <div>
          <dd>{known ? fmt.number(sessions) : '–'}</dd>
          <dt>{t('projects.sessions')}</dt>
        </div>
        <div>
          <dd>{fmt.number(a.grown)}</dd>
          <dt>{t('app.page_grown')}</dt>
        </div>
        <div data-waiting={waiting > 0}>
          <dd>{fmt.number(waiting)}</dd>
          <dt>{t('common.pendingReview')}</dt>
        </div>
      </dl>
      <footer>
        <span>
          <ClientLogo c={a.client} />
        </span>
        {uses && (
          <span title={uses}>
            <Blocks />
            <span className="cut">{uses}</span>
          </span>
        )}
        <span className="projectLearns">
          <i className="dot" data-s={known && a.learns === 'on' ? 'on' : undefined} />
          {known ? t(learning[a.learns]) : t('common.notScanned')}
        </span>
        {!a.gone && !projectHost?.runUnavailable && (
          <button className="btn small" onClick={() => ctx.run(a.id)}>
            <Play />
            {t('projects.run')}
          </button>
        )}
      </footer>
    </article>
  )
}

/** The session that matters most right now. */
function Now({ x, open }: { x: Seen; open: () => void }) {
  const { t } = useI18n()
  const time = useMoment((now) => roughly(t, now - x.since))
  const sign = x.mood === 'waiting' || x.mood === 'working' ? x.mood : 'on',
    word = x.fresh ? t('terminals.done') : t(`terminals.mood_${x.mood}`)
  return (
    <button className="projectNow" data-s={sign} title={x.title} onClick={open}>
      <Signal state={sign} />
      <b className="cut">{x.title}</b>
      <span>{word + ' · ' + time}</span>
    </button>
  )
}

/** What is needed now and then. */
function More({ ctx, a, remove }: { ctx: Ctx; a: Card; remove: () => void }) {
  const { t } = useI18n()
  const button = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false)
  const label = t('projects.more', { name: a.name })
  const act = (run: () => void) => () => {
    show(false)
    run()
  }
  return (
    <>
      <button
        ref={button}
        className="iconBtn small"
        aria-label={label}
        data-tip={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        <Ellipsis />
      </button>
      {open && (
        <Popover at={button} close={() => show(false)} label={label} align="right" role="menu">
          <button
            disabled={!!projectHost?.runUnavailable}
            role="menuitem"
            onClick={act(() => ctx.run(a.id))}
          >
            <SquareTerminal />
            {t('terminals.newSession')}
          </button>
          <button role="menuitem" onClick={act(() => ctx.editIcon(a.id))}>
            <Palette />
            {t('agents.editIcon')}
          </button>
          {!a.gone && projectHost && <projectHost.Export root={a.root} />}
          {!projectHost && (
            <button
              role="menuitem"
              onClick={act(() => void preview.show(a.id, '', 'folder').catch(ctx.fail))}
            >
              <FolderOpen />
              {t('map.openFolder')}
            </button>
          )}
          <hr />
          <button role="menuitem" className="danger" onClick={act(remove)}>
            <Trash2 />
            {t('projects.remove')}
          </button>
        </Popover>
      )}
    </>
  )
}
