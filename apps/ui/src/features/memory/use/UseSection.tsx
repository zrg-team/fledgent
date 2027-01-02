import { clients, type Client, type Memory, type MemoryFull } from '@fledgent/contracts'
import { Link2 } from 'lucide-react'
import { useMemo, type CSSProperties } from 'react'
import { Facts } from '../../../components/details/Facts'
import { Logo } from '../../../components/Logo'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import { kindIcons } from '../kinds'
import { Bars } from './Bars'
import { calendar, matesOf, type Used } from './model'

/** A list of other notes at the end of one. */
const line = /(?:^|\n)(Related: .*\]\])\s*$/
/** The text with a link to another note at its end. */
export const withLink = (text: string, name: string) => {
  const end = text.trimEnd()
  return line.test(end) ? `${end}, [[${name}]]` : `${end}\n\nRelated: [[${name}]]`
}

/** How often sessions use a memory, and what they open together with it. */
export function UseSection({
  used,
  full,
  all,
  colors,
  busy,
  open,
  link,
}: {
  used: Used
  full: MemoryFull
  /** All memories of the page. */
  all: readonly Memory[]
  colors?: ReadonlyMap<string, string>
  busy: boolean
  open: (id: string) => void
  /** Adds a link to the end of the text. Missing where the text cannot be changed. */
  link?: (name: string) => void
}) {
  const { t, fmt } = useI18n()
  const { id } = full.card!,
    use = used.of.get(id)
  const days = useMemo(() => calendar(used, id), [used, id]),
    mates = useMemo(() => matesOf(used, id), [used, id])
  const near = new Set([...full.links, ...full.back].map((n) => n.id)),
    strongest = mates[0]?.much ?? 1
  if (!use?.reads && !use?.writes)
    return (
      <section>
        <h3>{t('memoryUse.title')}</h3>
        <small>{t(used.reading === null ? 'memoryUse.neverAbout' : 'memoryUse.still')}</small>
      </section>
    )
  const figure = (value: number, name: string) => (
    <div>
      <strong>{fmt.number(value)}</strong>
      <small>{name}</small>
    </div>
  )
  // Only those that have opened it, the busiest first.
  const by = (Object.entries(use.clients) as [Client, number][])
    .filter(([, count]) => count)
    .sort((a, b) => b[1] - a[1])
  return (
    <>
      <section>
        <h3>{t('memoryUse.title')}</h3>
        <div className="useFigures">
          {figure(use.reads, t('memoryUse.figureOpened', { count: use.reads }))}
          {figure(use.sessions, t('memoryUse.figureSessions', { count: use.sessions }))}
          {figure(use.writes, t('memoryUse.figureChanged', { count: use.writes }))}
        </div>
        {use.reads > 0 && <Bars of={days} name="useOwn" />}
        <Facts
          rows={[
            [t('memoryUse.last'), use.at !== null && fmt.time(use.at)],
            [t('memoryUse.lastChanged'), use.changed !== null && fmt.time(use.changed)],
            [
              t('memoryUse.by'),
              by.length > 0 && (
                <span className="useBy">
                  {by.map(([c, count]) => (
                    <span key={c} data-client={c}>
                      <Logo index={clients.indexOf(c)} />
                      {names[c]} <b>{fmt.number(count)}</b>
                    </span>
                  ))}
                </span>
              ),
            ],
          ]}
        />
      </section>
      {mates.length > 0 && (
        <section>
          <h3>{t('memoryUse.along')}</h3>
          <ul className="useMates">
            {mates.map((mate) => {
              const other = all.find((m) => m.id === mate.id)
              if (!other) return null
              const Icon = kindIcons[other.kind],
                about = t('memoryUse.both', { count: mate.sessions })
              return (
                <li
                  key={mate.id}
                  style={
                    { '--k': colors?.get(mate.id), '--much': mate.much / strongest } as CSSProperties
                  }
                >
                  <button data-tip={about} onClick={() => open(mate.id)}>
                    <Icon />
                    <span className="cut">{other.title}</span>
                    <i aria-hidden="true" />
                    <small>{fmt.number(mate.sessions)}</small>
                  </button>
                  {link && mate.name && !near.has(mate.id) && (
                    <button
                      className="iconBtn"
                      disabled={busy}
                      aria-label={t('memoryUse.link', { title: other.title })}
                      data-tip={t('memoryUse.linkTip')}
                      onClick={() => link(mate.name!)}
                    >
                      <Link2 />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </>
  )
}
