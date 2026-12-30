import { Setting } from '../../components/Setting'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { goesOn, problemOf, share, titleOf } from './model'
import { UpdateButton } from './UpdateButton'
import { updating, useAutomatic, useUpdate } from './store'

/** Which version this is, whether there is a newer one, and whether it may be downloaded by itself. */
export function UpdateSettings() {
  const { t, fmt } = useI18n()
  const news = useUpdate(),
    automatic = useAutomatic()
  // In the browser the app comes from its source code.
  if (!news) return null
  const { able, current, stage, failed } = news,
    looked = updating.lookedAt(),
    part = share(news)
  function state() {
    if (!able) return t('update.own')
    if (stage === 'looking') return t('update.looking')
    if (part !== undefined) return `${titleOf(news!, t)} · ${Math.floor(part * 100)}%`
    if (failed) return `${problemOf(news!, t)} ${failed.why}`
    if (stage === 'ready') return `${titleOf(news!, t)}. ${t('update.readyHint')}`
    if (stage !== 'idle') return titleOf(news!, t)
    return looked ? t('update.newest', { time: fmt.time(looked) }) : t('update.each')
  }
  return (
    <section className="card pad">
      <Setting title={'Fledgent ' + current} body={state()}>
        {able &&
          (stage === 'found' || stage === 'ready' ? (
            <UpdateButton news={news} />
          ) : (
            <button className="btn" disabled={goesOn(news)} onClick={() => void updating.look()}>
              {t('update.look')}
            </button>
          ))}
      </Setting>
      {able && (
        <Setting title={t('update.auto')} body={t('update.autoHint')}>
          <Toggle
            on={automatic}
            label={t('update.auto')}
            flip={() => updating.setAutomatic(!automatic)}
          />
        </Setting>
      )}
    </section>
  )
}
