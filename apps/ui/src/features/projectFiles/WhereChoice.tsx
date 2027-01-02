import { Check } from 'lucide-react'
import type { FilePlace } from '@fledgent/contracts'
import { useI18n } from '../../i18n/I18nProvider'
import { asking, blocking } from '../tasks/location'
import { canIgnore, places, type Controls } from './model'
import { PlaceArt } from './PlaceArt'

/** What a place means, in one sentence. With what stops the second one, if anything does. */
export function usePlaces(controls?: Controls) {
  const { t, fmt } = useI18n()
  const no = controls && blocking(controls)
  const about = (place: FilePlace) => {
    if (place !== 'ignored') return t(`projectFiles.${place}Hint`)
    if (no && (no.state === 'followed' || no.state === 'missing' || no.state === 'refused'))
      return t(`projectFiles.control_${no.state}`, { system: no.title })
    return t('projectFiles.ignoredHint', {
      count: controls?.length ?? 1,
      systems: controls?.length
        ? fmt.list(controls.map((x) => x.title))
        : t('projectFiles.sourceControl'),
    })
  }
  return { about, shown: places.filter((p) => p !== 'ignored' || controls?.length) }
}

/** One question with three answers. The second one is only there when a source control has the folder. */
export function WhereChoice({
  value,
  controls,
  disabled,
  choose,
}: {
  value: FilePlace
  controls?: Controls
  disabled?: boolean
  choose: (place: FilePlace) => void
}) {
  const { t } = useI18n()
  const { about, shown } = usePlaces(controls)
  return (
    <div className="pfChoice" role="radiogroup" aria-label={t('projectFiles.askTitle')}>
      {shown.map((x) => (
        <label key={x} data-on={x === value || undefined}>
          <input
            type="radio"
            name="pfWhere"
            checked={x === value}
            disabled={disabled || (x === 'ignored' && !canIgnore(controls))}
            onChange={() => choose(x)}
          />
          <PlaceArt where={x} />
          <span>
            <b>{t(`projectFiles.${x}`)}</b>
            <small>{about(x)}</small>
          </span>
        </label>
      ))}
    </div>
  )
}

/** A rule that counts for more than this project is only added after a yes. */
export function AskRule({
  controls,
  disabled,
  agree,
}: {
  controls: Controls
  disabled?: boolean
  agree: () => void
}) {
  const { t } = useI18n()
  return (
    <div className="pfWhole" data-ask role="group">
      <div>
        {asking(controls).map((x) => (
          <p key={x.name}>
            {t(x.state === 'team' ? 'projectFiles.askTeam' : 'projectFiles.askComputer', {
              system: x.title,
              file: x.file ?? x.title,
            })}
          </p>
        ))}
        <div className="pfActs">
          <button type="button" className="btn small" disabled={disabled} onClick={agree}>
            <Check />
            {t('tasks.askAdd')}
          </button>
        </div>
      </div>
    </div>
  )
}
