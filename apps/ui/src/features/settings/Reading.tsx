import type { Ctx } from '../../app/context'
import { ClientPicker } from '../../components/ClientPicker'
import { Setting } from '../../components/Setting'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { clientsHere, worked } from '../../lib/here'

/** Events start most readings. This is for the time without any. In seconds. */
const intervals = [900, 3600, 21600, 86400]

/** Which sessions the agent reads, and how often. */
export function Reading({ ctx }: { ctx: Ctx }) {
  const { t, fmt } = useI18n()
  const { a, send } = ctx,
    s = a.settings,
    only = s.source === 'all' ? undefined : s.source,
    // Sessions can still be read when the program of their client is gone.
    from = clientsHere(a, [only, ...worked([a])])
  const auto = (change: Partial<Pick<typeof s, 'enabled' | 'source' | 'interval'>>) =>
    void send({
      ...{ op: 'auto', enabled: s.enabled, source: s.source, interval: s.interval },
      ...change,
    })
  return (
    <section className="card pad">
      <h2>{t('settings.reading')}</h2>
      <Setting title={t('settings.background')} body={t('settings.backgroundHint')}>
        <Toggle
          label={t('settings.background')}
          on={s.enabled}
          flip={() => auto({ enabled: !s.enabled })}
        />
      </Setting>
      {from.length > 1 && (
        <Setting title={t('settings.source')} body={t('settings.sourceHint')}>
          <ClientPicker
            label={t('settings.source')}
            all={t('common.allClients')}
            list={from}
            client={only}
            choose={(c) => auto({ source: c ?? 'all' })}
          />
        </Setting>
      )}
      <Setting title={t('settings.interval')} body={t('settings.intervalHint')}>
        <select
          aria-label={t('settings.interval')}
          value={s.interval}
          onChange={(e) => auto({ interval: +e.target.value })}
        >
          {[...new Set([...intervals, s.interval])]
            .sort((a, b) => a - b)
            .map((x) => (
              <option key={x} value={x}>
                {fmt.duration(x)}
              </option>
            ))}
        </select>
      </Setting>
      {!a.grow?.sessions && (
        <Setting title={t('settings.prepare')} body={t('settings.prepareHint')}>
          <Toggle
            label={t('settings.prepare')}
            on={!!a.sleepAuto}
            flip={() => send({ op: 'sleepAuto', enabled: !a.sleepAuto })}
          />
        </Setting>
      )}
    </section>
  )
}
