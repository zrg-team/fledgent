import type { AgentIcon, Client } from '@fledgent/contracts'
import { clients as every } from '@fledgent/contracts'
import { Check } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import type { BitScene } from '../../app/bitScene'
import { Bot, Brand } from '../../components/Brand'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { Count } from './Count'
import { Folder } from './Folder'
import { next } from './next'
import type { Link } from './Sky'
import { Typed } from './Typed'

/** What somebody in the picture says. */
export type Say = {
  text: string
  /** The answer itself, before what is said about it. */
  title?: string
  /** Several things, one below the other. */
  lines?: string[]
  more?: number
  tone?: 'good' | 'ask' | 'none'
  /** Where it stands. */
  from?: string
  /** It is the newer one, and so it counts. */
  newer?: boolean
}
export type Show = {
  /** Without it there are no clients to be seen. */
  away?: boolean
  /** What everybody is asked. */
  ask?: string
  says?: Partial<Record<Client, Say>>
  links?: Partial<Record<Client, Link>>
  counts?: Partial<Record<Client, number>>
  /** How much of it all of them know, from 0 to 100. Without it the folder is still closed. */
  part?: number
  /** What Bit does beside the project, and says about it. */
  bit?: BitScene
  hint?: Say
  /** The project knows something new, so its ring lights up. */
  glow?: boolean
}

/** The project in the middle, and around it everybody who works on it. It stays while the steps change. */
export function World({
  show,
  clients,
  index,
  icon,
}: {
  show: Show
  clients: readonly Client[]
  index: number
  icon?: AgentIcon
}) {
  const { t, fmt } = useI18n()
  const { part } = show
  return (
    <div className="obWorld" data-away={show.away || undefined} inert={show.away}>
      <p className="obAsk" data-on={!!show.ask || undefined} aria-live="polite">
        {show.ask && <span key={show.ask}>{show.ask}</span>}
      </p>
      <div className="obClients">
        {clients.map((c, i) => {
          const say = show.says?.[c],
            count = show.counts?.[c]
          return (
            <div
              className="obClient"
              key={c}
              data-link={show.links?.[c]}
              style={{ '--i': i } as CSSProperties}
            >
              <div className="obSaid">{say && <Bubble say={say} delay={i * 140} />}</div>
              <div className="obPlate" data-node={c}>
                <Logo index={every.indexOf(c)} />
              </div>
              <div className="obName" data-node={c + '-foot'}>
                <b>{names[c]}</b>
                {count !== undefined && (
                  <small>
                    <Count of={count} /> {t('setup.thingsKnown', { count })}
                  </small>
                )}
              </div>
            </div>
          )
        })}
        <div className="obClient obFuture" style={{ '--i': clients.length } as CSSProperties}>
          <div className="obSaid" />
          <div className="obPlate obSome" aria-hidden="true">
            {next.map((x) => (
              <svg key={x.name} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd">
                {x.paths.map((d) => (
                  <path key={d} d={d} />
                ))}
              </svg>
            ))}
          </div>
          <div className="obName" data-node="future-clients-foot">
            <b>{t('setup.futureClients')}</b>
            <small>{fmt.list(next.map((x) => x.name))}</small>
          </div>
        </div>
      </div>
      <div className="obMiddle">
        <div
          className="obCore"
          data-node="core"
          data-full={(show.glow ?? part === 100) || undefined}
          data-asks={Object.values(show.links ?? {}).includes('ask') || undefined}
        >
          {part === undefined ? (
            <Folder small open />
          ) : (
            <>
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle cx="60" cy="60" r="55" />
                <circle
                  cx="60"
                  cy="60"
                  r="55"
                  pathLength="100"
                  style={{ strokeDashoffset: 100 - part }}
                />
              </svg>
              <Bot n={index} icon={icon} />
              <span className="obPart">
                <Count of={part} />% <i>{t('setup.same')}</i>
              </span>
            </>
          )}
        </div>
        {show.bit && (
          <div className="obHost" key={show.hint?.text ?? ''}>
            <Brand scene={show.bit} />
            {show.hint && <Bubble say={show.hint} side />}
          </div>
        )}
      </div>
    </div>
  )
}

function Bubble({ say, side, delay = 0 }: { say: Say; side?: boolean; delay?: number }) {
  const { t } = useI18n()
  const { text, title, lines, tone, from } = say
  const words: ReactNode = lines ? (
    <ul>
      {lines.map((x) => (
        <li key={x}>
          <Check />
          <span className="cut">{x}</span>
        </li>
      ))}
      {(say.more ?? 0) > 0 && <li className="obMore">{t('setup.andMore', { count: say.more! })}</li>}
    </ul>
  ) : (
    <>
      {title && <b className="cut">{title}</b>}
      <Typed text={text} delay={delay} />
    </>
  )
  return (
    <div className="obBubble" data-tone={tone} data-side={side || undefined}>
      {say.newer && <em className="obBadge">{t('setup.newest')}</em>}
      <div className="obSay" key={tone}>
        {tone === 'good' && !lines && !!text && <Check />}
        {words}
      </div>
      {from && (
        <small className="obFrom cut" title={from}>
          {from}
        </small>
      )}
    </div>
  )
}
