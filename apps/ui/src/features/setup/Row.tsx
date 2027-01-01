import type { Client, Memory, Mismatch } from '@fledgent/contracts'
import { ArrowRight, Check, CircleSlash2, Minus } from 'lucide-react'
import { memo } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { kindIcon } from './icons'
import { canPick, learns, sideOf, skips, type Answer } from './model'
import { outcome, titleOf, useAbout, valueOf } from './words'

/**
 * One mismatch on one line: what it is about, what each client has, and what counts for all of them.
 * Where nothing shows what is right, another answer can be clicked.
 */
export const Row = memo(function Row({
  x,
  answer,
  why,
  clients,
  chosen,
  open,
  pick,
}: {
  x: Mismatch
  answer: Answer
  /** Why this counts. */
  why: string
  clients: readonly Client[]
  /** Its details are open. */
  chosen: boolean
  open: (id: string) => void
  pick: (id: string, answer: Answer) => void
}) {
  const { t } = useI18n()
  const Icon = kindIcon[x.area],
    title = titleOf(x),
    free = canPick(x) && !x.safe,
    single = x.sides.length < 2
  return (
    <div
      className="mmRow"
      data-id={x.id}
      data-two={(free && single) || undefined}
      aria-current={chosen || undefined}
    >
      <button className="mmOpen" aria-label={title} onClick={() => open(x.id)} />
      <i className="mmIcon">
        <Icon />
        <Check />
      </i>
      <span className="mmName">
        <b className="cut" title={title}>
          {title}
        </b>
        <small className="cut">{why}</small>
      </span>
      <div className="mmCells">
        {clients.map((c) => {
          const side = sideOf(x, c),
            skipped = skips(x, c),
            words = skipped ? t('setup.skips') : side ? valueOf(t, x, side) : t('setup.lacks')
          // Orange is what does not fit. Whoever is right stays calm.
          const state = skipped || !side ? 'none' : learns(x, answer, c) ? 'wrong' : 'has'
          const body = (
            <>
              {skipped ? <CircleSlash2 /> : side ? single && <Check /> : <Minus />}
              <span className="cut">{words}</span>
            </>
          )
          const i = side ? x.sides.indexOf(side) : -1,
            text = side && !single ? (side.text ?? words) : undefined
          return free && !single && side ? (
            <button
              key={c}
              className="mmCell"
              data-client={names[c]}
              data-pick
              aria-pressed={answer === i}
              title={text}
              onClick={() => pick(x.id, i)}
            >
              {body}
            </button>
          ) : (
            <span key={c} className="mmCell" data-client={names[c]} data-is={state} title={text}>
              {body}
            </span>
          )
        })}
      </div>
      {free && single ? (
        <span className="mmEnd mmPicks" data-picked={answer === 0 || answer === 'leave' || undefined}>
          <button aria-pressed={answer === 0} onClick={() => pick(x.id, 0)}>
            {t('setup.give')}
          </button>
          <button aria-pressed={answer === 'leave'} onClick={() => pick(x.id, 'leave')}>
            {t('setup.leave')}
          </button>
        </span>
      ) : (
        <span className="mmEnd" data-s={answer === 'leave' ? 'drop' : undefined}>
          <ArrowRight />
          <b className="cut">{outcome(t, x, answer)}</b>
        </span>
      )}
    </div>
  )
})

/** A memory that not every client has, and who gets it. */
export const LoneRow = memo(function LoneRow({
  x,
  clients,
  chosen,
  open,
}: {
  x: Memory
  clients: readonly Client[]
  chosen: boolean
  open: (id: string) => void
}) {
  const { t } = useI18n()
  const about = useAbout()
  const Icon = kindIcon.memory
  return (
    <div className="mmRow" data-id={x.id} aria-current={chosen || undefined}>
      <button className="mmOpen" aria-label={x.title} onClick={() => open(x.id)} />
      <i className="mmIcon">
        <Icon />
        <Check />
      </i>
      <span className="mmName">
        <b className="cut" title={x.title}>
          {x.title}
        </b>
        <small className="cut">{about.ago(x.at)}</small>
      </span>
      <div className="mmCells">
        {clients.map((c) => {
          const has = x.clients.includes(c)
          return (
            <span key={c} className="mmCell" data-client={names[c]} data-is={has ? 'has' : 'none'}>
              {has ? <Check /> : <Minus />}
              <span className="cut">{t(has ? 'setup.has' : 'setup.lacks')}</span>
            </span>
          )
        })}
      </div>
      <span className="mmEnd">
        <ArrowRight />
        <b className="cut">{t('setup.allGet')}</b>
      </span>
    </div>
  )
})
