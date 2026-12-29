import type { Place } from '@fledgent/contracts'
import { Folder, HardDrive } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { placeNames, samePlace } from './model'

/** Folders that are likely, so that nobody has to type a path. */
export function Places({
  places,
  folder,
  move,
}: {
  places: Place[]
  folder: string
  move: (folder: string) => void
}) {
  const { t } = useI18n()
  const titles = placeNames(places.map((x) => x.path))
  return (
    <div className="places" role="group" aria-label={t('apps.places')}>
      {places.map(({ path, projects }, i) => (
        <button
          key={path}
          type="button"
          className="btn small"
          aria-pressed={samePlace(path, folder)}
          data-tip={projects ? path + ' · ' + t('apps.placeProjects', { count: projects }) : path}
          onClick={() => move(path)}
        >
          {/^[a-z]:$/i.test(titles[i]) ? <HardDrive /> : <Folder />}
          <span className="cut">{titles[i]}</span>
          {projects > 0 && <em>{projects}</em>}
        </button>
      ))}
    </div>
  )
}
