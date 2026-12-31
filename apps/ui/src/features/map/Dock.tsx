import { type LucideIcon, RefreshCw, Sparkles } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import type { Optimize } from '../optimize/useOptimize'
import { Profile } from '../overview/Profile'

/**
 * What can be done with the whole project, on a bar that floats above its map. What is about one part
 * of it, like its proposals or a new skill, has its place in the node of that part.
 */
export function Dock(props: { ctx: Ctx; optimize: Optimize }) {
  const { t } = useI18n()
  return (
    <div className="dock" role="toolbar" aria-label={t('map.work')} data-foot>
      <ProjectActions {...props} primary />
    </div>
  )
}

export function ProjectActions({
  ctx,
  optimize,
  primary,
}: {
  ctx: Ctx
  optimize: Optimize
  primary?: boolean
}) {
  const { t } = useI18n()
  const { a, send } = ctx
  return (
    <>
      {/* An agent that learns by itself reads new sessions as they come. */}
      {!a.grow?.sessions && (
        <Act
          icon={RefreshCw}
          name={t('common.rescan')}
          turns={ctx.reading === 'scan'}
          disabled={ctx.working || ctx.reading === 'scan'}
          act={() => send({ op: 'scan', source: a.settings.source })}
        />
      )}
      <Profile ctx={ctx} />
      <button
        className={primary ? 'btn primary' : 'btn soft'}
        aria-expanded={optimize.open}
        aria-label={t('optimize.title')}
        data-tip={t('optimize.title')}
        data-when="icon"
        title={t('optimize.about')}
        onClick={() => (optimize.open ? optimize.show(false) : optimize.begin())}
      >
        <Sparkles />
        <span>{t('optimize.title')}</span>
        {optimize.running && !optimize.open && (
          <i className="optimizeLive" title={t('optimize.running')} />
        )}
      </button>
    </>
  )
}

/** One of the quiet buttons of the bar. With little room only its icon shows. */
function Act({
  icon: Icon,
  name,
  turns,
  disabled,
  act,
}: {
  icon: LucideIcon
  name: string
  turns?: boolean
  disabled?: boolean
  act: () => void
}) {
  return (
    <button
      className="btn ghost"
      data-tip={name}
      data-when="icon"
      aria-label={name}
      disabled={disabled}
      onClick={act}
    >
      <Icon className={turns ? 'turning' : undefined} />
      <span>{name}</span>
    </button>
  )
}
