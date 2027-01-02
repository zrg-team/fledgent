import { clients, type Memory, type MemoryKeeper } from '@fledgent/contracts'
import { useState } from 'react'
import type { AppCtx } from '../../app/context'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Facts } from '../../components/details/Facts'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names, ownText } from '../../lib/clients'
import { keeperState } from './Keepers'
import { KeeperSwitch } from './KeeperSwitch'
import { MemoryRow } from './MemoryRow'

/** So many memories are shown at first. */
const first = 8

/** What one client has written in this project, and nothing about the others. */
export function KeeperHere({
  ctx,
  keeper: k,
  here,
  shares,
  list,
  colors,
  open,
}: {
  ctx: AppCtx
  keeper: MemoryKeeper
  /** Its program is on this computer. */
  here: boolean
  /** All clients of the project write to one memory. */
  shares: boolean
  /** All memories of the project, the newest first. */
  list: readonly Memory[]
  colors?: ReadonlyMap<string, string>
  open: (id: string) => void
}) {
  const { t, fmt } = useI18n()
  const [all, showAll] = useState(false)
  const name = { client: names[k.client] },
    own = list.filter((m) => m.from === k.client),
    short = !all && own.length > first + 1
  return (
    <>
      <DetailsTitle
        mark={
          <span className="tile" data-client={k.client}>
            <Logo index={clients.indexOf(k.client)} />
          </span>
        }
        kind={t(keeperState(k, here, shares))}
      >
        {name.client}
      </DetailsTitle>
      <p>
        {shares
          ? t('memory.keeperProject', name)
          : (ownText(t, k.client, 'memory') ?? t('memory.keeperAbout', name))}
      </p>
      {here && !shares && <KeeperSwitch ctx={ctx} keeper={k} />}
      <Facts
        rows={[
          [
            t('memory.keeperWrote'),
            t('memory.keeperPart', { count: own.length, total: fmt.number(list.length) }),
          ],
          [
            t('memory.keeperLast'),
            own.length ? fmt.time(Math.max(...own.map((m) => m.at))) : t('memory.never'),
          ],
        ]}
      />
      {own.length > 0 && (
        <section>
          <h3>{t('memory.keeperHere')}</h3>
          <div className="memWrote">
            {own.slice(0, short ? first : own.length).map((m) => (
              <MemoryRow
                key={m.id}
                memory={m}
                color={colors?.get(m.id)}
                who={false}
                chosen={false}
                added={false}
                open={open}
              />
            ))}
          </div>
          {short && (
            <button className="link" onClick={() => showAll(true)}>
              {t('memory.showAll')} ({fmt.number(own.length)})
            </button>
          )}
        </section>
      )}
    </>
  )
}
