import type { TeamQuestion, WorkItem, WorkVersion } from '@fledgent/contracts'
import { Check, MessagesSquare } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import type { WorkArea } from '../../app/modes'
import { useI18n } from '../../i18n/I18nProvider'
import { pending } from '../team/questionModel'
import { doingOf, folderOf, roundsOf } from './model'
import { openWork } from './store'

/** More than these get a field to search them. */
const many = 8

/** Every work of the project with all its versions. A click opens it in the version that was chosen. */
export function AllWork({
  ctx,
  area,
  items,
  more,
  questions,
  labelOf,
}: {
  ctx: Ctx
  area: WorkArea
  items: WorkItem[]
  /** So many are not listed. */
  more: number
  questions: TeamQuestion[]
  labelOf: (version: WorkVersion, of: WorkItem) => string
}) {
  const { t, fmt } = useI18n()
  const [text, search] = useState('')
  const last = (item: WorkItem) => item.versions.at(-1)!
  const wanted = text.trim().toLowerCase()
  const found = wanted ? items.filter((x) => x.key.toLowerCase().includes(wanted)) : items
  function open(item: WorkItem, version?: WorkVersion) {
    openWork(ctx.a.id, item.key, version && { file: version === last(item) ? undefined : version.file })
    ctx.go(area.one)
  }
  return (
    <div className="workAll">
      {items.length > many && (
        <input
          type="search"
          aria-label={t(`work.find_${area.kind}`)}
          placeholder={t(`work.find_${area.kind}`)}
          value={text}
          onChange={(e) => search(e.target.value)}
        />
      )}
      <ul>
        {found.map((item) => {
          const doing = doingOf(roundsOf(questions, item.key))
          const { approved } = item
          return (
            <li key={item.key}>
              <button type="button" className="workName" onClick={() => open(item)}>
                <b className="cut">{item.name}</b>
                <small className="cut">
                  {[folderOf(item.key), fmt.moment(last(item).at)].filter(Boolean).join(' · ')}
                </small>
              </button>
              {doing && pending(doing.answer) && (
                <span className="workBusy">
                  <MessagesSquare />
                  {t(doing.answer.waiting ? 'work.isWaiting' : 'work.isWorking', {
                    name: doing.answer.name,
                  })}
                </span>
              )}
              <div className="workStrip">
                {item.versions.map((v) => (
                  <button key={v.file} type="button" title={v.file} onClick={() => open(item, v)}>
                    {labelOf(v, item)}
                    {approved?.file === v.file && (
                      <Check aria-label={t('work.approved')} data-stale={!approved.same || undefined} />
                    )}
                  </button>
                ))}
              </div>
            </li>
          )
        })}
      </ul>
      {!found.length && <p>{t('common.filterNone')}</p>}
      {more > 0 && !wanted && <p>{t('work.more', { count: more })}</p>}
    </div>
  )
}
