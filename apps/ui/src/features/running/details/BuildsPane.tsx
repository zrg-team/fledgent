import type { LiveBuild, LiveBuilds } from '@fledgent/contracts'
import { CirclePlay } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../../app/context'
import { Toggle } from '../../../components/Toggle'
import { useI18n } from '../../../i18n/I18nProvider'
import { elapsed } from '../../../lib/elapsed'
import { useMoment } from '../../../lib/useSecond'
import { frontOf, isOfOthers, isOn, moodOf, noteOf, shortOf } from '../builds'
import { Since } from '../Since'
import type { Open } from '../nodes'
import { BuildLink } from './BuildLink'
import { Part } from './parts'

/** All CI runs of the project, and the switch that decides whether GitHub is asked for them. */
export function BuildsPane({ ctx, seen, open }: { ctx: Ctx; seen: LiveBuilds; open: Open }) {
  const { t } = useI18n()
  const front = frontOf(seen)
  const note = noteOf(seen)
  const own = [...front, ...seen.runs.filter((b) => !isOfOthers(b) && !front.includes(b))]
  const others = seen.runs.filter(isOfOthers)
  const rows = (list: LiveBuild[]) => <BuildRows list={list} at={seen.at ?? 0} open={open} />
  return (
    <>
      <div className="eyeline">
        {note ? t(`builds.${note}`) : t('builds.running', { count: seen.runs.filter(isOn).length })}
      </div>
      <h2>{t('builds.title')}</h2>
      <p>{t('builds.body')}</p>
      <Switch ctx={ctx} on={seen.on} />
      {seen.on && seen.problem && (
        <p className="rnNoText">{t(`builds.${seen.problem}`, { file: seen.file ?? '' })}</p>
      )}
      {own.length > 0 && <Part name={t('builds.yours')}>{rows(own)}</Part>}
      {others.length > 0 && <Part name={t('builds.ofOthers')}>{rows(others)}</Part>}
      {seen.on && seen.at !== null && <Asked at={seen.at} />}
    </>
  )
}

export function BuildRows({ list, at, open }: { list: LiveBuild[]; at: number; open: Open }) {
  return (
    <ul className="rowList">
      {list.map((b) => (
        <Row key={b.id} b={b} at={at} open={open} />
      ))}
    </ul>
  )
}

/** It moves at once, and back when the change fails. */
function Switch({ ctx, on }: { ctx: Ctx; on: boolean }) {
  const { t } = useI18n()
  const [next, choose] = useState<boolean>()
  const shown = next ?? on
  async function flip() {
    choose(!shown)
    await ctx.send({ op: 'builds', enabled: !shown })
    choose(undefined)
  }
  return (
    <ul className="rowList rnSwitch">
      <li className="row">
        <span>
          <b>{t('builds.ask')}</b>
          <small>{t('builds.askBody')}</small>
        </span>
        <Toggle
          label={t('builds.ask')}
          on={shown}
          disabled={next !== undefined}
          flip={() => void flip()}
        />
      </li>
    </ul>
  )
}
function Asked({ at }: { at: number }) {
  const { t } = useI18n()
  const time = useMoment((now) => elapsed(t, now - at))
  return <small className="rnFresh">{t('builds.asked', { time })}</small>
}

function Row({ b, at, open }: { b: LiveBuild; at: number; open: Open }) {
  const { t } = useI18n()
  return (
    <li className="row openRow rnBox" data-mood={moodOf(b, at)}>
      <span className="tile">
        <CirclePlay />
      </span>
      <button
        className="rowOpen"
        title={b.name + ' · ' + b.title}
        onClick={() => open({ pane: 'build', id: b.id })}
      >
        <b className="cut">{b.name}</b>
        <small className="cut">{b.title}</small>
        <small>
          <em>{t(`builds.state_${b.state}`)}</em> · <Since b={b} /> · {b.branch && b.branch + ' · '}
          {shortOf(b.commit)}
        </small>
      </button>
      <BuildLink name={b.name} url={b.url} />
    </li>
  )
}
