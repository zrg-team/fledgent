import { removable, type InstalledSkill, type Kit } from '@fledgent/contracts'
import { ArchiveRestore, FlaskConical, GraduationCap, RefreshCw, Sparkles } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Chip } from '../../components/Chip'
import { Grade } from '../../components/Grade'
import { Fact } from '../../components/PageBar'
import { Filters } from '../../components/shelf/Filters'
import { SearchBox } from '../../components/shelf/SearchBox'
import { ShelfHead, type ShelfPart } from '../../components/shelf/ShelfHead'
import { ShelfTable } from '../../components/shelf/ShelfTable'
import { ToolButton, ToolRow } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { byUse, suggested, tokensOf, usedHere } from '../../lib/kit'
import { matches } from '../../lib/matches'
import { CleanUp } from './CleanUp'
import { SkillPanel } from './SkillPanel'
import { TestSkills } from './TestSkills'

const filters = {
  filterAll: () => true,
  filterUsed: usedHere,
  filterClean: (s: InstalledSkill, kit: Kit) => suggested(kit).includes(s),
  filterRepo: (s: InstalledSkill) => s.scope !== 'user',
  filterUser: (s: InstalledSkill) => s.scope === 'user',
}
type Filter = keyof typeof filters

/** What an installed skill is worth, in one word and its tone. */
export function worthOf(s: InstalledSkill) {
  if (s.kept) return { word: 'skills.adviceKept', tone: 'good' } as const
  const tone = removable.includes(s.advice) ? 'warn' : s.advice === 'keep' ? 'good' : undefined
  return { word: `skills.advice_${s.advice}`, tone } as const
}

/** The installed skills: how good they are, who uses them and which ones can go. */
export function Mine({
  ctx,
  kit,
  show,
  chosen,
  open,
}: {
  ctx: Ctx
  kit: Kit
  show: (part: ShelfPart) => void
  /** The skill whose details are open. */
  chosen?: string
  open: (id?: string) => void
}) {
  const { t, fmt } = useI18n()
  const { send, working, doing, reading } = ctx
  const [filter, select] = useState<Filter>('filterAll'),
    [query, search] = useState(''),
    [cleaning, clean] = useState<string[]>(),
    [testing, test] = useState<string[]>()
  const list = kit.skills
    .filter((s) => filters[filter](s, kit) && matches(query, s.name, s.description))
    .sort(byUse)
  const waste = suggested(kit)
  const checking = doing === 'checkSkills' || reading === 'checkSkills'
  const detail = kit.skills.find((s) => s.id === chosen)
  const uses = (s: InstalledSkill) => (kit.at ? s.use : undefined)
  return (
    <>
      <ShelfHead
        of="skills"
        count={kit.skills.length}
        chosen="installed"
        choose={show}
        facts={
          !!kit.skills.length && (
            <>
              <Fact>
                {kit.at
                  ? t('skills.factUsed', {
                      used: kit.skills.filter(usedHere).length,
                      count: kit.skills.length,
                      span: kit.days,
                    })
                  : t('skills.factUnknown')}
              </Fact>
              <Fact>{t('skills.factTokens', { count: tokensOf(kit.skills) })}</Fact>
            </>
          )
        }
      />
      {!!kit.skills.length && (
        <ToolRow
          tools={
            <>
              <ToolButton
                quiet
                icon={RefreshCw}
                name={t(checking ? 'skills.checking' : 'skills.checkUsage')}
                busy={checking}
                disabled={working || checking}
                onClick={() => send({ op: 'checkSkills' })}
              />
              <ToolButton
                icon={FlaskConical}
                name={t('skills.test')}
                more={t('skills.testTitle')}
                disabled={working}
                onClick={() => test(kit.skills.map((s) => s.id))}
              />
              {!!waste.length && (
                <ToolButton
                  main
                  icon={Sparkles}
                  name={t('skills.clean', { count: waste.length })}
                  more={t('skills.cleanSaves', { tokens: fmt.number(tokensOf(waste)) })}
                  onClick={() => clean(waste.map((s) => s.id))}
                />
              )}
            </>
          }
        >
          <Filters
            label={t('skills.filters')}
            chosen={filter}
            choose={select}
            items={(Object.keys(filters) as Filter[]).map((id) => ({
              id,
              name: t(`skills.${id}`),
              count: kit.skills.filter((s) => filters[id](s, kit)).length,
            }))}
          />
          <SearchBox
            label={t('skills.find')}
            placeholder={t('skills.find')}
            value={query}
            change={search}
            clear={() => search('')}
          />
        </ToolRow>
      )}
      {list.length ? (
        <ShelfTable
          label={t('skills.installedTab')}
          name={t('skills.colSkill')}
          items={list}
          id={(s) => s.id}
          lead={(s) => ({
            mark: <Grade grade={s.grade} score={s.score} />,
            name: s.name,
            about: s.description,
          })}
          chosen={chosen}
          open={open}
          columns={[
            {
              name: t('skills.colUse'),
              from: 'm',
              value: (s) => fmt.number(uses(s)?.here ?? 0),
            },
            {
              name: t('skills.colAll'),
              from: 'l',
              value: (s) => fmt.number(uses(s)?.all ?? 0),
            },
            {
              name: t('skills.colLast'),
              from: 'l',
              value: (s) => {
                const use = uses(s)
                return !use ? '–' : use.last ? fmt.time(use.last) : t('skills.never')
              },
            },
            { name: t('skills.colCost'), from: 'm', value: (s) => fmt.number(s.tokens) },
            {
              name: t('skills.colAdvice'),
              side: 'left',
              value: (s) => {
                const { word, tone } = worthOf(s)
                return <Chip tone={tone}>{t(word)}</Chip>
              },
            },
          ]}
        />
      ) : (
        <div className="card blank">
          <GraduationCap />
          <h2>
            {t(
              !kit.skills.length
                ? 'skills.noneInstalled'
                : query
                  ? 'skills.noneFound'
                  : 'skills.noneInFilter',
            )}
          </h2>
          {!kit.skills.length && (
            <>
              <p>{t('skills.noneInstalledBody')}</p>
              <button className="btn primary" onClick={() => show('discover')}>
                {t('skills.goDiscover')}
              </button>
            </>
          )}
        </div>
      )}
      {!!kit.skills.length && (
        <p className="shelfNote">
          {!!kit.at && t('skills.checkedAt', { time: fmt.time(kit.at) }) + '. '}
          {t('skills.checkUsageBody')}
        </p>
      )}
      {!!kit.removed.length && (
        <section className="shelfPart">
          <h2>{t('skills.removedTitle')}</h2>
          <ul className="rowList">
            {kit.removed.map((x) => (
              <li className="row" key={x.id}>
                <span>
                  <b>{x.name}</b>
                  <small className="cut">
                    {t('skills.removedAt', { time: fmt.time(x.at) })} · {x.places.join(', ')}
                  </small>
                </span>
                <button
                  className="btn small"
                  onClick={() => send({ op: 'restoreSkill', removed: x.id })}
                >
                  <ArchiveRestore />
                  {t('skills.restore')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {detail && (
        <SkillPanel
          ctx={ctx}
          s={detail}
          kit={kit}
          close={() => open(undefined)}
          remove={() => clean([detail.id])}
          test={() => test([detail.id])}
        />
      )}
      {cleaning && <CleanUp ctx={ctx} kit={kit} ids={cleaning} close={() => clean(undefined)} />}
      {testing && <TestSkills ctx={ctx} kit={kit} ids={testing} close={() => test(undefined)} />}
    </>
  )
}
