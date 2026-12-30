import type { Result, Results, SiteRun } from '@fledgent/contracts'
import { ExternalLink, Globe } from 'lucide-react'
import { useState } from 'react'
import { Filters } from '../../components/shelf/Filters'
import { useI18n } from '../../i18n/I18nProvider'
import { commandOf, folderOf, groupOf, icons, kinds, nameOf, website, type Kind } from './model'

/** So many results fit without a filter. */
const few = 8
/** Keep long sessions cheap to render while every file remains linkable. */
const batch = 100

export function ResultList({
  results: { files, more, site, run },
  chosen,
  choose,
  external,
  since,
}: {
  results: Results
  chosen?: string
  choose: (path: string) => void
  /** Session lists show the full path and a separate action for the default app. */
  external?: (file: Result) => void
  since: number
}) {
  const { t } = useI18n()
  const [only, narrow] = useState<Kind>()
  const [limit, show] = useState(batch)
  const some = kinds.filter((kind) => files.some((x) => groupOf(x) === kind))
  // The last file of a kind can be gone.
  const kind = only && some.includes(only) ? only : undefined
  const filtered = kind ? files.filter((x) => groupOf(x) === kind) : files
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
          choose={(id) => {
            narrow(id === 'all' ? undefined : id)
            show(batch)
          }}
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
      {filtered.slice(0, limit).map((x) => (
        <Row
          key={x.path}
          x={x}
          current={x.path === chosen}
          fresh={x.at > since}
          choose={() => choose(x.path)}
          external={external}
        />
      ))}
      {filtered.length > limit && (
        <button className="btn" onClick={() => show(limit + batch)}>
          {t('common.showMore')} · {filtered.length - limit}
        </button>
      )}
      {more > 0 && !kind && <p>{t('preview.more', { count: more })}</p>}
    </nav>
  )
}

function Row({
  x,
  current,
  fresh,
  choose,
  external,
}: {
  x: Result
  current: boolean
  fresh: boolean
  choose: () => void
  external?: (file: Result) => void
}) {
  const { t, fmt } = useI18n()
  const Icon = icons[x.kind],
    name = nameOf(x, t)
  // With a title the name of the file helps, because many pages have the same title.
  const place = external || x.title ? x.path : folderOf(x.path)
  const about = x.kind === 'pictures' ? t('preview.pictures', { count: x.count ?? 0 }) : place
  const open = external && x.external ? () => external(x) : undefined
  const row = (
    <button
      className="tmRow"
      aria-current={current || undefined}
      onClick={(e) => (open && (e.ctrlKey || e.metaKey) ? open() : choose())}
      title={x.path}
    >
      <span className="tile">
        <Icon />
      </span>
      <span>
        <b className="cut">{name}</b>
        <small className={external ? 'pvPath' : 'cut'}>
          {[fmt.moment(x.at), about].filter(Boolean).join(' · ')}
        </small>
      </span>
      {fresh && (
        <em className="count" data-tone="live">
          {t('preview.fresh')}
        </em>
      )}
    </button>
  )
  if (!open) return row
  const label = t('preview.defaultApp')
  return (
    <div className="pvRow">
      {row}
      <button className="iconBtn" data-tip={label} aria-label={label + ' · ' + x.path} onClick={open}>
        <ExternalLink />
      </button>
    </div>
  )
}
