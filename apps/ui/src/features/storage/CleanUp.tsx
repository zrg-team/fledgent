import type { FreePart, StoragePart, StorageRow } from '@fledgent/contracts'
import { BrushCleaning } from 'lucide-react'
import { useState } from 'react'
import type { AppCtx } from '../../app/context'
import { Choices } from '../../components/Choices'
import { Confirm } from '../../components/Confirm'
import { Tick } from '../../components/Tick'
import { useI18n } from '../../i18n/I18nProvider'
import { names, namesOf } from '../../lib/clients'
import { dayOf, daysAgo } from '../../lib/dates'
import { storage } from '../../services/api'
import { packers, packSaves, sizeOf, sum } from './model'

const ages = [7, 14, 30]
/** Sessions that were not used for some days, because the newest ones may go on. */
export const oldOnes = (rows: StorageRow[], days = ages[0]) =>
  sum(rows.filter((r) => r.day < dayOf(daysAgo(days))))

/** Everything that nobody needs any more, and old sessions that can be made smaller. */
export function CleanUp({
  ctx,
  parts = [],
  rows,
  agent,
  close,
}: {
  ctx: AppCtx
  /** Absent for one project, because these belong to the clients. */
  parts?: StoragePart[]
  rows: StorageRow[]
  /** Only its sessions. */
  agent?: string
  close: () => void
}) {
  const { t, fmt } = useI18n()
  const list = parts.filter(
    (p): p is StoragePart & { id: FreePart } =>
      p.free >= 1e6 && ['programs', 'temp', 'cache', 'left'].includes(p.id),
  )
  const name = (p: StoragePart) => p.client + p.id
  const [off, setOff] = useState<ReadonlySet<string>>(new Set()),
    [packs, setPacks] = useState(!!agent),
    [age, setAge] = useState(ages[0])
  const old = oldOnes(rows, age),
    packed = packs && old.packs > 0
  const chosen = list.filter((p) => !off.has(name(p)))
  const total = chosen.reduce((n, p) => n + p.free, 0) + (packed ? packSaves(old.packBytes) : 0)
  async function clean() {
    if (!agent)
      return ctx.submit({
        op: 'storageClean',
        parts: chosen.map(({ client, id }) => ({ client, id })),
        ...(packed && { pack: daysAgo(age) }),
      })
    const { ids } = await storage.ids({ agent, before: daysAgo(age) })
    return ctx.submit({ op: 'storageChange', act: 'pack', ids })
  }
  return (
    <Confirm
      title={t('storage.clean')}
      action={t('storage.cleanNow')}
      icon={BrushCleaning}
      name="wideDialog"
      disabled={!total}
      note={total > 0 && t('storage.frees', { size: sizeOf(fmt, total) })}
      close={close}
      // It goes on by itself, and the bell shows how far it is.
      run={async () => {
        void clean()
        return true
      }}
    >
      {!agent && <p>{t(list.length ? 'storage.cleanBody' : 'storage.nothingFree')}</p>}
      <div className="rowList">
        {list.map((p) => (
          <Tick
            key={name(p)}
            on={!off.has(name(p))}
            set={(on) => {
              const next = new Set(off)
              if (on) next.delete(name(p))
              else next.add(name(p))
              setOff(next)
            }}
            name={t(`storage.free_${p.id}`, { client: names[p.client] })}
            about={t(`storage.freeAbout_${p.id}`)}
          >
            {sizeOf(fmt, p.free)}
          </Tick>
        ))}
        <Tick
          on={packed}
          set={setPacks}
          disabled={!old.packs}
          name={t('storage.packOld', { clients: fmt.list(namesOf(packers)) })}
          about={t('storage.packOldAbout')}
        >
          {old.packs > 0 ? '≈ ' + sizeOf(fmt, packSaves(old.packBytes)) : '—'}
          <small>{t('storage.sessions', { count: old.packs })}</small>
        </Tick>
      </div>
      {packs && (
        <div className="formPart">
          <span className="formName">{t('storage.packAge')}</span>
          <Choices
            label={t('storage.packAge')}
            items={ages.map((id) => ({ id, name: t('costs.days', { count: id }) }))}
            chosen={age}
            choose={setAge}
          />
        </div>
      )}
    </Confirm>
  )
}
