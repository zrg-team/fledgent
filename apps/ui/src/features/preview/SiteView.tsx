import type { Site, SiteRun } from '@fledgent/contracts'
import { Globe, Play } from 'lucide-react'
import { useRef, useState } from 'react'
import { Terminal } from '../../components/Terminal'
import { useI18n } from '../../i18n/I18nProvider'
import { preview } from '../../services/api'
import { Composer } from './Composer'
import { commandOf, type Device } from './model'
import { Stage } from './Stage'
import { Toolbar } from './Toolbar'
import { useReview } from './useReview'
import type { Look } from './Viewer'

/** The website that the project starts with its own command. It runs only after a click. */
export function SiteView({
  ctx,
  sessions,
  others,
  beside,
  site,
  run,
  refresh,
}: Look & { site: Site; run?: SiteRun; refresh: () => Promise<void> }) {
  const { t } = useI18n()
  const { a } = ctx
  const frame = useRef<HTMLIFrameElement>(null)
  const [round, again] = useState(0),
    [device, turn] = useState<Device>('desktop'),
    [busy, wait] = useState(false)
  const shown = run?.state === 'ready' && run.url ? { url: run.url + '/' } : undefined
  const review = useReview(frame, shown?.url)
  async function act(what: () => Promise<unknown>) {
    wait(true)
    try {
      await what()
    } catch (e) {
      ctx.fail(e)
    }
    await refresh()
    wait(false)
  }
  const start = () => act(() => preview.run(a.id, !site.installed))
  const command = commandOf(site)
  const about = [command, site.folder && t('preview.inFolder', { folder: site.folder })]
    .filter(Boolean)
    .join(' ')
  return (
    <section className="pvView" aria-label={t('preview.site')}>
      <Toolbar
        icon={Globe}
        title={t('preview.site')}
        about={shown ? (run?.own ?? about) : about}
        others={others}
        beside={beside}
        device={shown && device}
        turn={turn}
        stop={run && run.state !== 'failed' ? () => void act(() => preview.stop(a.id)) : undefined}
        reload={shown && (() => again(round + 1))}
        browser={shown && (() => void preview.show(a.id, '', 'browser').catch(ctx.fail))}
      />
      {shown ? (
        <Stage
          key={round}
          ref={frame}
          shown={shown}
          title={t('preview.site')}
          device={device}
          picking={review.picking}
        />
      ) : run ? (
        <div className="pvRun">
          <p role="status">
            {t(run.state === 'failed' ? 'preview.failed' : `preview.${run.state as 'starting'}`, {
              command,
            })}
          </p>
          <Terminal key={run.terminal} id={run.terminal} label={command} />
          {run.state === 'failed' && (
            <button className="btn primary" disabled={busy} onClick={() => void start()}>
              <Play />
              {t('preview.startAgain')}
            </button>
          )}
        </div>
      ) : (
        <div className="pvEmpty pvFile">
          <Globe />
          <h2>{t('preview.siteTitle')}</h2>
          <p>{t(site.installed ? 'preview.siteBody' : 'preview.siteInstall', { command: about })}</p>
          <button className="btn primary" disabled={busy} onClick={() => void start()}>
            <Play />
            {t(site.installed ? 'preview.start' : 'preview.installStart')}
          </button>
        </div>
      )}
      {(!beside || (shown && !!sessions.length)) && (
        <Composer
          ctx={ctx}
          sessions={sessions}
          what={t('preview.theSite', { command: about })}
          review={shown && review}
          device={shown && device}
          beside={!!beside}
        />
      )}
    </section>
  )
}
