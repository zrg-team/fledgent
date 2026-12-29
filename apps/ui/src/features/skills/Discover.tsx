import {
  marketViews,
  type Kit,
  type MarketSkill,
  type MarketView,
  type SkillSource,
  type Topic,
} from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { GraduationCap, LoaderCircle, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { Fact } from '../../components/PageBar'
import { Filters } from '../../components/shelf/Filters'
import { SearchBox } from '../../components/shelf/SearchBox'
import { ShelfHead, type ShelfPart } from '../../components/shelf/ShelfHead'
import { Shop } from '../../components/shelf/Shop'
import { ToolButton, ToolRow } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { trendsOf } from './market'
import { SkillCard } from './SkillCard'
import { SkillDetails } from './SkillDetails'
import { Target, type Place } from './Target'
import { useTopics } from './useTopics'
import { keyOfPick, useMarket } from './useMarket'

/** An address, or owner/repo and owner/repo/skill. Those open one skill instead of a search. */
const isLink = (text: string) => /^https?:\/\//i.test(text) || /^[\w.-]+(\/[\w.-]+){1,2}$/.test(text)

/** The skill market: what is popular, what is growing and what fits this repo. */
export function Discover({
  ctx,
  kit,
  show,
  place,
  changePlace,
  installing,
  quick,
  install,
  opened,
  open,
}: {
  ctx: Ctx
  kit: Kit
  show: (part: ShelfPart) => void
  place: Place
  changePlace: (next: Place) => void
  /** The one that is being installed. */
  installing: string
  quick: (s: MarketSkill) => void
  install: (from: SkillSource, risk?: boolean) => Promise<boolean>
  /** The one whose details are open. */
  opened?: SkillSource
  open: (from?: SkillSource) => void
}) {
  const { t, fmt } = useI18n()
  const [view, select] = useState<MarketView>('popular'),
    [topic, choose] = useState<Topic>(),
    [typed, type] = useState(''),
    [query, search] = useState('')
  const { data, problem, loading, filling, notes, more, again } = useMarket(ctx.a.id, {
    view,
    topic,
    query,
  })
  const topics = useTopics(data?.topics)

  function submit() {
    const text = typed.trim()
    if (isLink(text)) open({ link: text })
    else search(text)
  }
  function clear() {
    type('')
    search('')
  }
  const isInstalled = (s: MarketSkill) =>
    kit.skills.some((x) => x.scope !== 'learned' && (x.name === s.name || x.origin?.id === s.id))
  const about = query
    ? t('skills.viewNote_search', { query })
    : view !== 'fits'
      ? t(`skills.viewNote_${view}`)
      : data?.stack.length
        ? t('skills.viewNote_fits', { stack: data.stack.join(', ') })
        : t('skills.viewNote_fitsNone')
  const { week, growth, fastest } = trendsOf(data?.topics ?? [])
  const signed = (n: number) => (n > 0 ? '+' : '') + fmt.percent(n)
  const busy = loading || filling
  return (
    <>
      <ShelfHead
        of="skills"
        count={kit.skills.length}
        chosen="discover"
        choose={show}
        facts={
          data && (
            <>
              <Fact>{t('skills.factListed', { count: data.listed })}</Fact>
              <Fact>
                {t('skills.factWeek', { installs: fmt.compact(week) }) +
                  (growth === undefined ? '' : ` (${signed(growth)})`)}
              </Fact>
              {fastest && (
                <Fact>
                  {t('skills.factFastest', {
                    topic: t(`skills.topic_${fastest.topic}`),
                    percent: signed(fastest.by),
                  })}
                </Fact>
              )}
            </>
          )
        }
      />
      <ToolRow
        tools={
          <>
            <ToolButton
              quiet
              icon={RefreshCw}
              name={t('skills.refresh')}
              more={data?.at ? t('skills.listAt', { time: fmt.time(data.at) }) : undefined}
              busy={busy}
              onClick={again}
            />
            <Target place={place} change={changePlace} />
          </>
        }
      >
        <Filters
          label={t('skills.views')}
          chosen={query ? undefined : view}
          choose={(v) => {
            select(v)
            clear()
          }}
          items={marketViews.map((id) => ({ id, name: t(`skills.view_${id}`) }))}
        />
        <SearchBox
          label={t('skills.search')}
          placeholder={t('skills.searchPlaceholder')}
          value={typed}
          change={type}
          clear={clear}
          clearable={!!(typed || query)}
          submit={submit}
          note={t('skills.searchNote')}
        />
      </ToolRow>
      {!!data?.missing.length && (
        <Notice kind="warn">{t('skills.missingSites', { sites: data.missing.join(', ') })}</Notice>
      )}
      {problem && (
        <Notice kind="warn">
          {translateText(problem, t)}{' '}
          <button className="link" onClick={again}>
            {t('skills.tryAgain')}
          </button>
        </Notice>
      )}
      {loading && !data && (
        <div className="card blank">
          <LoaderCircle className="turning" />
          <p>{t('skills.loading')}</p>
        </div>
      )}
      {data && (
        <Shop
          title={t('skills.topicsTitle')}
          note={t('skills.topicsNote')}
          all={t('skills.allTopics')}
          topics={topics}
          chosen={topic}
          choose={choose}
          about={about}
          found={t('skills.found', { count: data.found })}
          busy={loading}
          more={data.more ? more : undefined}
        >
          {data.items.map((s) => {
            const key = keyOfPick(s)
            return (
              <SkillCard
                key={key}
                s={s}
                note={s.note ?? notes[key]}
                installed={isInstalled(s)}
                installing={installing === key}
                blocked={!!installing}
                on={!!opened && 'id' in opened && keyOfPick(opened) === key}
                open={() => open({ registry: s.registry, id: s.id })}
                install={() => quick(s)}
              />
            )
          })}
          {!data.items.length && !loading && (
            <div className="card blank">
              <GraduationCap />
              <h2>{t('skills.noneFound')}</h2>
              <p>{t('skills.noneFoundBody')}</p>
            </div>
          )}
        </Shop>
      )}
      <p className="shelfNote">{t('skills.searchNote')}</p>
      {opened && (
        <SkillDetails
          key={'link' in opened ? opened.link : keyOfPick(opened)}
          ctx={ctx}
          from={opened}
          place={place}
          changePlace={changePlace}
          install={install}
          close={() => open(undefined)}
        />
      )}
    </>
  )
}
