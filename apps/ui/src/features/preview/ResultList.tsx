import type { Result, Results, SiteRun } from '@fledgent/contracts'
import { Globe } from 'lucide-react'
import { useState } from 'react'
import { Filters } from '../../components/shelf/Filters'
import { useI18n } from '../../i18n/I18nProvider'
import { commandOf, folderOf, groupOf, icons, kinds, nameOf, website, type Kind } from './model'

/** So many results fit without a filter. */
const few = 8

export function ResultList({
  results: { files, more, site, run },
  chosen,
  choose,
  since,
}: {
  results: Results
  chosen?: string
  choose: (path: string) => void
  since: number
}) {
  const { t } = useI18n()
  const [only, narrow] = useState<Kind>()
  const some = kinds.filter((kind) => files.some((x) => groupOf(x) === kind))
  // The last file of a kind can be gone.
  const kind = only && some.includes(only) ? only : undefined
  return (
    <nav className="pvList" aria-label={t('app.page_results')}>
      {site && (
        <div className="pvSite">
          <button
            className="tmRow"
            aria-current={chosen === website || undefined}
            onClick={() => choose(website)}
          >
            <span className="tile">
              <Globe />
            </span>
            <span>
              <b className="cut">{t('preview.site')}</b>
              <small className="cut" data-state={run?.state}>
                {run ? t(`preview.state_${run.state satisfies SiteRun['state']}`) : commandOf(site)}
              </small>
            </span>
          </button>
        </div>
      )}
      {files.length > few && some.length > 1 && (
        <Filters<Kind | 'all'>
          label={t('preview.filter')}
          chosen={kind ?? 'all'}
          choose={(id) => narrow(id === 'all' ? undefined : id)}
          items={[
            { id: 'all', name: t('preview.all'), count: files.length },
            ...some.map((id) => ({
              id,
              name: t(`preview.kinds_${id}`),
              count: files.filter((x) => groupOf(x) === id).length,
            })),
          ]}
        />
      )}
      {files
        .filter((x) => !kind || groupOf(x) === kind)
        .map((x) => (
          <Row
            key={x.path}
            x={x}
            current={x.path === chosen}
            fresh={x.at > since}
            choose={() => choose(x.path)}
          />
        ))}
      {more > 0 && !kind && <p>{t('preview.more', { count: more })}</p>}
    </nav>
  )
}

function Row({
  x,
  current,
  fresh,
  choose,
}: {
  x: Result
  current: boolean
  fresh: boolean
  choose: () => void
}) {
  const { t, fmt } = useI18n()
  const Icon = icons[x.kind],
    name = nameOf(x, t)
  // With a title the name of the file helps, because many pages have the same title.
  const place = x.title ? x.path : folderOf(x.path)
  const about = x.kind === 'pictures' ? t('preview.pictures', { count: x.count ?? 0 }) : place
  return (
    <button className="tmRow" aria-current={current || undefined} onClick={choose} title={x.path}>
      <span className="tile">
        <Icon />
      </span>
      <span>
        <b className="cut">{name}</b>
        <small className="cut">{[fmt.moment(x.at), about].filter(Boolean).join(' · ')}</small>
      </span>
      {fresh && (
        <em className="count" data-tone="live">
          {t('preview.fresh')}
        </em>
      )}
    </button>
  )
}
