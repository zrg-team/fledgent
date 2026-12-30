import { programs, type App, type Machine, type View } from '@fledgent/contracts'
import { Check, GraduationCap, MonitorCog, TriangleAlert, Wrench } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { Cover } from './covers/Cover'
import { lacking, usersOf } from './model'
import { type createPreviews, usePreview } from './usePreview'

/** One app in the gallery: what it makes, what is in it and whether it works here. */
export function AppCard({
  app,
  agents,
  machine,
  motion,
  previews,
  open,
}: {
  app: App
  agents: View[]
  machine?: Machine
  motion: boolean
  previews: ReturnType<typeof createPreviews>
  open: () => void
}) {
  const { t } = useI18n()
  const { mounted, playing, bind } = usePreview(previews, motion)
  const projects = usersOf(agents, app.id).length,
    [missing] = lacking(app, machine)
  const contents = [
    [GraduationCap, app.skills.length, t('apps.skillCount', { count: app.skills.length })],
    [Wrench, app.tools.length, t('apps.toolCount', { count: app.tools.length })],
    [MonitorCog, app.programs.length, t('apps.programCount', { count: app.programs.length })],
  ] as const
  return (
    <button className="card appCard" data-app={app.id} onClick={open} {...bind}>
      <Cover id={app.id} playing={playing} mounted={mounted} />
      <span className="appText">
        <b>{t(`appText.${app.id}_name`)}</b>
        <span>{t(`appText.${app.id}_line`)}</span>
        <span className="appFoot">
          {contents.map(
            ([Icon, count, label]) =>
              count > 0 && (
                <span key={label} role="img" aria-label={label} data-tip={label}>
                  <Icon />
                  {count}
                </span>
              ),
          )}
          {projects > 0 ? (
            <em data-tone="good">
              <Check />
              {t('apps.inProjects', { count: projects })}
            </em>
          ) : (
            missing && (
              <em data-tone="ask">
                <TriangleAlert />
                {t('apps.needsProgram', { name: programs[missing.id].title })}
              </em>
            )
          )}
        </span>
      </span>
    </button>
  )
}
