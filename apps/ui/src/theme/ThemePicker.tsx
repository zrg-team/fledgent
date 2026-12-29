import type { CSSProperties } from 'react'
import { Setting } from '../components/Setting'
import { Toggle } from '../components/Toggle'
import { useI18n } from '../i18n/I18nProvider'
import type { Pair } from './palette'
import { presetIds } from './presets'
import { lookOf, pairOf, setTheme, useTheme, type Choice, type Theme } from './store'

const choices: Choice[] = ['system', ...presetIds, 'own']

/** All themes with a small picture each, and the two colors for one of your own. */
export function ThemePicker() {
  const { t } = useI18n()
  const theme = useTheme()
  // Without colors of their own, users start with those they have in front of them.
  const own = theme.own ?? pairOf(theme)
  const paint = (change: Partial<Pair>) => setTheme({ choice: 'own', own: { ...own, ...change } })
  return (
    <section className="card pad themes">
      <div>
        <h2 id="themeTitle">{t('theme.title')}</h2>
        <p>{t('theme.hint')}</p>
      </div>
      <div className="themeGrid" role="radiogroup" aria-labelledby="themeTitle">
        {choices.map((choice) => (
          <label key={choice} className="themeCard">
            <input
              type="radio"
              name="theme"
              checked={theme.choice === choice}
              onChange={() => (choice === 'own' ? paint({}) : setTheme({ choice }))}
            />
            <span className="themeViews" aria-hidden="true">
              {choice === 'system' ? (
                <>
                  <View choice="graphite" />
                  <View choice="paper" />
                </>
              ) : (
                <View choice={choice} own={own} />
              )}
            </span>
            {t(`theme.name_${choice}`)}
          </label>
        ))}
      </div>
      {theme.choice === 'own' && (
        <div className="themeOwn">
          {(['base', 'accent'] as const).map((part) => (
            <label key={part}>
              <input
                type="color"
                value={own[part]}
                onChange={(e) => paint({ [part]: e.target.value })}
              />
              <span>
                {t(`theme.${part}`)}
                <small>{own[part]}</small>
              </span>
            </label>
          ))}
          <p>{t('theme.ownHint')}</p>
        </div>
      )}
      {lookOf(theme).scheme === 'light' && (
        <Setting title={t('theme.terminals')} body={t('theme.terminalsHint')}>
          <Toggle
            label={t('theme.terminals')}
            on={theme.darkTerminals}
            flip={() => setTheme({ darkTerminals: !theme.darkTerminals })}
          />
        </Setting>
      )}
    </section>
  )
}

/** The app in small: the menu, a card with text, and a button. */
function View(from: Pick<Theme, 'choice' | 'own'>) {
  const { scheme, style } = lookOf(from)
  return (
    <span className="themeView" data-scheme={scheme} style={style as CSSProperties}>
      <i />
      <span>
        <b />
        <em />
        <u />
      </span>
    </span>
  )
}
