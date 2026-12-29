import { iconEffects, iconMotions, iconSpeeds, type AgentIcon } from '@fledgent/contracts'
import { Tick } from '../../components/Tick'
import { useI18n } from '../../i18n/I18nProvider'
import { reactsToActivity } from './projectPose'

export type PreviewMode = 'motion' | 'hover' | 'working' | 'waiting'

export function IconMotion({
  icon,
  change,
  setPreview,
}: {
  icon: AgentIcon
  change: (part: Partial<AgentIcon>) => void
  setPreview: (mode: PreviewMode) => void
}) {
  const { t } = useI18n()
  const adaptive = reactsToActivity(icon)
  const options = iconMotions
    .filter((m) => !icon.pixels || m !== 'blink')
    .map((m) => (
      <option key={m} value={m}>
        {t(`agents.motion_${m}`)}
      </option>
    ))
  const choices = [icon.motion, icon.working, icon.waiting, icon.hover]
  const moves = adaptive || choices.some((m) => m && m !== 'none' && m !== 'blink')
  const animated = moves || choices.includes('blink') || (icon.effect && icon.effect !== 'none')
  function motion(mode: PreviewMode) {
    return (
      <label>
        {t(`agents.${mode}`)}
        <select
          value={icon[mode] ?? ''}
          onChange={(e) => {
            change({ [mode]: e.target.value || undefined })
            setPreview(mode)
          }}
        >
          {mode !== 'motion' && (
            <option value="">
              {t(adaptive && mode !== 'hover' ? 'agents.automaticMotion' : 'agents.same')}
            </option>
          )}
          {options}
        </select>
      </label>
    )
  }
  return (
    <>
      <div className="rowList">
        <Tick
          name={t('agents.adaptiveMotion')}
          on={adaptive}
          disabled={icon.motion === 'none'}
          set={(on) => {
            change({ adaptive: on })
            setPreview(on ? 'working' : 'motion')
          }}
        />
        {!icon.pixels && (
          <Tick
            name={t('agents.blink')}
            on={!!icon.blink}
            disabled={!moves}
            set={(blink) => change({ blink })}
          />
        )}
      </div>
      <div className="iconMotion">
        {motion('motion')}
        <label>
          {t('agents.speed')}
          <select
            disabled={!animated}
            value={icon.speed}
            onChange={(e) => change({ speed: e.target.value as AgentIcon['speed'] })}
          >
            {iconSpeeds.map((s) => (
              <option key={s} value={s}>
                {t(`agents.speed_${s}`)}
              </option>
            ))}
          </select>
        </label>
        {motion('hover')}
        <label>
          {t('agents.effect')}
          <select
            value={icon.effect ?? 'none'}
            onChange={(e) => change({ effect: e.target.value as AgentIcon['effect'] })}
          >
            {iconEffects.map((x) => (
              <option key={x} value={x}>
                {t(`agents.effect_${x}`)}
              </option>
            ))}
          </select>
        </label>
        {motion('working')}
        {motion('waiting')}
      </div>
      <label className="iconIntensity">
        <span className="between">
          {t('agents.intensity')} <b>{icon.intensity ?? 100}%</b>
        </span>
        <input
          type="range"
          min="25"
          max="175"
          step="5"
          value={icon.intensity ?? 100}
          disabled={!moves}
          onChange={(e) => change({ intensity: e.target.valueAsNumber })}
        />
      </label>
      <small>{t('agents.hoverHint')}</small>
    </>
  )
}
