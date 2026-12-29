import type { AgentIcon } from '@fledgent/contracts'
import { Pipette } from 'lucide-react'
import { useId, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'

export const swatches = [
  ['mint', '#96ead1'],
  ['sky', '#63d5ff'],
  ['blue', '#759dff'],
  ['violet', '#bb98ff'],
  ['pink', '#ff93cf'],
  ['coral', '#ff817c'],
  ['orange', '#ffa861'],
  ['gold', '#ffda65'],
  ['lime', '#b0e875'],
  ['snow', '#f4f6ff'],
  ['slate', '#738496'],
  ['ink', '#10201d'],
] as const

type Part = 'color' | 'accent' | 'eyes'

export function IconColors({
  icon,
  change,
}: {
  icon: AgentIcon
  change: (part: Partial<AgentIcon>) => void
}) {
  const { t } = useI18n()
  return (
    <>
      {(['color', 'accent', 'eyes'] as const).map((part) => (
        <ColorField
          key={part}
          part={part}
          color={icon[part]}
          set={(color) => change({ [part]: color })}
        />
      ))}
      <small>{t(icon.pixels ? 'agents.pixelColors' : 'agents.colorHint')}</small>
    </>
  )
}

function ColorField({
  part,
  color,
  set,
}: {
  part: Part
  color?: string
  set: (value?: string) => void
}) {
  const { t } = useI18n()
  const id = useId()
  // Keep incomplete input out of the saved icon and the live preview.
  const [typed, type] = useState<string>()
  const invalid = typed !== undefined
  const current = color ?? (part === 'accent' ? '#ffb65c' : '#10201d')
  const label = t(`agents.${part}`)
  function choose(value?: string) {
    type(undefined)
    set(value)
  }
  return (
    <div>
      <h3>
        {label}
        {part !== 'color' && (
          <button
            type="button"
            className="link"
            aria-pressed={!color && !invalid}
            onClick={() => choose()}
          >
            {t('agents.automatic')}
          </button>
        )}
      </h3>
      <div className="iconColors">
        <div className="iconSwatches" role="radiogroup" aria-label={label}>
          {swatches.map(([key, hex]) => (
            <label key={key} style={{ backgroundColor: hex }} title={t(`agents.color_${key}`)}>
              <input
                type="radio"
                name={id}
                aria-label={t(`agents.color_${key}`)}
                checked={!invalid && hex === color?.toLowerCase()}
                onChange={() => choose(hex)}
              />
            </label>
          ))}
        </div>
        <div className="iconHex">
          <label title={t('agents.customColor')}>
            <Pipette />
            <input
              type="color"
              aria-label={label + ' · ' + t('agents.customColor')}
              value={current}
              onChange={(e) => choose(e.target.value)}
            />
          </label>
          <span>#</span>
          <input
            type="text"
            aria-label={label + ' · ' + t('agents.hex')}
            aria-invalid={invalid}
            aria-describedby={invalid ? id + 'invalid' : undefined}
            spellCheck={false}
            autoComplete="off"
            pattern="[a-fA-F0-9]{6}"
            required={invalid}
            maxLength={7}
            placeholder={t('agents.auto')}
            onFocus={(e) => e.currentTarget.select()}
            value={typed ?? color?.slice(1) ?? ''}
            onChange={(e) => {
              const value = e.target.value.replace(/^#/, '')
              if (/^[0-9a-f]{6}$/i.test(value)) choose('#' + value)
              else type(value)
            }}
          />
        </div>
      </div>
      {invalid && (
        <small id={id + 'invalid'} role="alert" data-tone="ask">
          {t('agents.invalidHex')}
        </small>
      )}
    </div>
  )
}
