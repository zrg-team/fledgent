import { Search, Zap } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { docFile } from '../../lib/skills'

/** More files than this need a search field. */
const plenty = 8

/** Creates a skill from one chosen file, about a topic if the user names one. */
export function OneFile({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a, send, working } = ctx
  const files = Object.entries(a.documents?.files ?? {}).sort(([x], [y]) => x.localeCompare(y))
  const [picked, pick] = useState(''),
    [search, setSearch] = useState(''),
    [topic, setTopic] = useState('')
  const file = files.some(([name]) => name === picked) ? picked : ''
  const shown = files.filter(([name]) => name.toLowerCase().includes(search.trim().toLowerCase()))
  return (
    <form
      className="card pad space"
      onSubmit={(e) => {
        e.preventDefault()
        void send({ op: 'readDocuments', file, topic: topic.trim() || undefined })
      }}
    >
      <h2>{t('documents.oneTitle')}</h2>
      {!files.length && <p>{t('documents.oneEmpty')}</p>}
      {files.length > plenty && (
        <label className="field">
          <Search />
          <input
            type="search"
            aria-label={t('documents.search')}
            placeholder={t('documents.search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      )}
      {!!files.length && (
        <div className="rowList docFiles" role="radiogroup" aria-label={t('documents.oneTitle')}>
          {shown.map(([name, { lines }]) => {
            const skills = a.policy.skills?.filter((s) => docFile(s) === name).length ?? 0
            return (
              <label className="row tick" key={name}>
                <input
                  type="radio"
                  name="document"
                  checked={name === file}
                  onChange={() => pick(name)}
                />
                <span>
                  <b>{name}</b>
                  <small>
                    {t('documents.guidance', { count: lines })}
                    {!!skills && ' · ' + t('map.skillCount', { count: skills })}
                  </small>
                </span>
              </label>
            )
          })}
          {!shown.length && <p className="row">{t('documents.noFile')}</p>}
        </div>
      )}
      {!!files.length && (
        <>
          <label>
            {t('documents.topic')}
            <input
              minLength={2}
              maxLength={140}
              value={topic}
              placeholder={t('documents.topicPlaceholder')}
              onChange={(e) => setTopic(e.target.value)}
            />
          </label>
          <small>{t('documents.topicHint')}</small>
          <button className="btn primary" disabled={working || !file}>
            <Zap />
            {t('documents.createOne')}
          </button>
        </>
      )}
    </form>
  )
}
