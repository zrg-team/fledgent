import type { Result } from '@fledgent/contracts'
import { AppWindow, FileCheck, FolderOpen, SquareArrowOutUpRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { localizeSample } from '../../demo/localize'
import { useI18n } from '../../i18n/I18nProvider'
import { preview } from '../../services/api'
import { icons, nameOf } from '../preview/model'
import type { Shared } from './Board'
import { Quick, Rest, Row, someOf } from './parts'

/** So many files are listed at first. */
const most = 4

/**
 * The newest thing that somebody can look at, as a small picture. A click shows it larger, with the
 * others below. Each of them is one more click away, and opens in the browser or in its folder.
 */
export function Results({ ctx, whole: { results }, folds, port }: Shared) {
  const { t, fmt } = useI18n()
  const { a, fail } = ctx
  const files = [...(results?.files ?? [])].sort((x, y) => y.at - x.at),
    isOpen = folds.isOpen('results')
  const [chosen, choose] = useState('')
  const now = files.find((x) => x.path === chosen) ?? files.find((x) => x.kind === 'page') ?? files[0]
  const first = isOpen ? now : files[0]
  if (!first)
    return (
      <div className="node" data-move="results" {...port('results')}>
        <div className="nodeRow">
          <FileCheck />
          <span>
            <b>{t('app.page_results')}</b>
            <small>{t(results ? 'overview.noResults' : 'preview.looking')}</small>
          </span>
        </div>
      </div>
    )
  const show = (path: string, where: 'browser' | 'folder' | 'program') => () =>
    preview.show(a.id, path, where).catch((e) => {
      fail(e)
      return false
    })
  const open = (x: Result, plain?: boolean) => (
    <Quick
      icon={x.kind === 'page' ? AppWindow : SquareArrowOutUpRight}
      name={t('overview.open')}
      tip={x.kind === 'page' ? t('preview.browser') : t('overview.program')}
      plain={plain}
      act={show(x.path, x.kind === 'page' ? 'browser' : 'program')}
    />
  )
  const shown = someOf(files, most, folds, 'results', (x) => x.path)
  return (
    <div className="node" data-move="results" {...port('results')}>
      <Row id="results" folds={folds} label={t('app.page_results')} name={isOpen ? '' : 'whResults'}>
        {isOpen ? <FileCheck /> : <Picture agent={a.id} x={first} />}
        <span>
          <b className="cut">
            {t('app.page_results')} <i>{fmt.number(files.length)}</i>
          </b>
          {!isOpen && (
            <>
              <span className="cut">{nameOf(first, t)}</span>
              <small className="cut">{fmt.moment(first.at)}</small>
            </>
          )}
        </span>
        {!isOpen && open(first)}
      </Row>
      {isOpen && (
        <div className="nodeBody whBody">
          <div className="whLarge">
            <Picture agent={a.id} x={first} />
          </div>
          <div className="whActs">
            {open(first)}
            <Quick icon={FolderOpen} name={t('preview.folder')} act={show(first.path, 'folder')} />
          </div>
          <div className="nodeLines">
            {shown.map((x) => {
              const Icon = icons[x.kind]
              return (
                <button
                  key={x.path}
                  className="nodeLine"
                  title={x.path}
                  aria-pressed={x === first}
                  onClick={() => choose(x.path)}
                >
                  <Icon />
                  <span className="cut">{nameOf(x, t)}</span>
                  <em>{fmt.moment(x.at)}</em>
                </button>
              )
            })}
          </div>
          <Rest
            id="results"
            folds={folds}
            more={files.length - shown.length}
            page={t('app.page_results')}
            go={() => ctx.go('results')}
          />
        </div>
      )}
    </div>
  )
}
const drawn = ['page', 'picture']
/** A page or a picture made small. Everything else, and what has nothing to draw, is its icon. */
function Picture({ agent, x }: { agent: string; x: Result }) {
  const { t } = useI18n()
  const { path, at } = x,
    Icon = icons[x.kind],
    draws = drawn.includes(x.kind)
  const [is, show] = useState<{ of: string; url: string | null; page?: string }>(),
    of = [agent, path, at].join('\n')
  useEffect(() => {
    if (!draws) return
    let stopped = false
    preview.still(agent, path).then(
      (still) => stopped || show({ of, ...still }),
      // The icon says enough when it cannot be drawn.
      () => {},
    )
    return () => {
      stopped = true
    }
  }, [of, draws])
  const { url, page } = is?.of === of ? is : {}
  return (
    <span className="whThumb">
      {page || url ? (
        <iframe
          // It cannot run anything. The address only counts as its own place, for its styles.
          sandbox={page ? '' : 'allow-same-origin'}
          {...(page ? { srcDoc: localizeSample(page, t) } : { src: url! })}
          tabIndex={-1}
          aria-hidden="true"
          title={path}
        />
      ) : (
        <Icon />
      )}
    </span>
  )
}
