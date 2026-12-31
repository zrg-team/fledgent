import {
  marketViews,
  type Kit,
  type MarketView,
  type MarketSkill,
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
import { marketSkill } from '../../services/api'
import { InstallMenu, projectId } from '../team/InstallMenu'
import { installForMember } from '../team/store'
import { installedSkill, trendsOf } from './market'
import { SkillCard } from './SkillCard'
import { SkillDetails } from './SkillDetails'
import type { Place } from './Target'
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
  install,
  opened,
  open,
}: {
  ctx: Ctx
  kit: Kit
  show: (part: ShelfPart) => void
  place: Place
  changePlace: (next: Place) => void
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
  const [menu, chooseFor] = useState<{ button: HTMLButtonElement; skill: MarketSkill }>()
  const [review, setReview] = useState<string>()
  const details = (from?: SkillSource, target?: string) => {
    setReview(target)
    open(from)
  }

  function submit() {
    const text = typed.trim()
    if (isLink(text)) details({ link: text })
    else search(text)
  }
  function clear() {
    type('')
    search('')
  }
  function listNote() {
    if (query) return t('skills.viewNote_search', { query })
    if (view === 'popular') return undefined
    if (view !== 'fits') return t(`skills.viewNote_${view}`)
    return data?.stack.length
      ? t('skills.viewNote_fits', { stack: data.stack.join(', ') })
      : t('skills.viewNote_fitsNone')
  }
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
        found={data && t('skills.found', { count: data.found })}
        tools={
          <ToolButton
            quiet
            icon={RefreshCw}
            name={t('skills.refresh')}
            more={data?.at ? t('skills.listAt', { time: fmt.time(data.at) }) : undefined}
            busy={busy}
            onClick={again}
          />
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
          about={listNote()}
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
                installed={!!installedSkill(kit, s)}
                on={!!opened && 'id' in opened && keyOfPick(opened) === key}
                open={() => details({ registry: s.registry, id: s.id })}
                install={(button) =>
                  chooseFor((old) => (old?.button === button ? undefined : { button, skill: s }))
                }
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
      {menu && (
        <InstallMenu
          key={keyOfPick(menu.skill)}
          ctx={ctx}
          at={{ current: menu.button }}
          kind="skills"
          name={menu.skill.name}
          close={() => chooseFor((current) => (current === menu ? undefined : current))}
          install={async (member) => {
            const { registry, id } = menu.skill
            const from = { registry, id }
            // Resolve the actual package name and keep warnings behind explicit approval.
            const d = await marketSkill(from, ctx.a.id)
            if (d.risky || d.installed) {
              chooseFor(undefined)
              if (!member) changePlace({ ...place, scope: 'repo' })
              details(from, member?.id ?? projectId)
              return false
            }
            if (!member)
              return ctx.send({ op: 'installSkill', from, clients: place.clients, scope: 'repo' })
            await installForMember(ctx.a.id, member.id, d.name, { op: 'teamInstallSkill', from })
            return true
          }}
        />
      )}
      {opened && (
        <SkillDetails
          key={('link' in opened ? opened.link : keyOfPick(opened)) + (review ?? '')}
          initialTarget={review}
          ctx={ctx}
          from={opened}
          place={place}
          changePlace={changePlace}
          install={install}
          close={() => details()}
        />
      )}
    </>
  )
}
