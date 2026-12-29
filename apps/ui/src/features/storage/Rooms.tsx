import { ChevronDown } from 'lucide-react'
import { ClientLogo } from '../../components/ClientLogo'
import { useI18n } from '../../i18n/I18nProvider'
import { type Kind, kindOf, kinds, type Room, sizeOf } from './model'

/** One line for each client: how much it takes, for what, and how much of that can go. */
export function Rooms({ list, measured }: { list: Room[]; measured: boolean }) {
  const { t } = useI18n()
  const most = Math.max(...list.map((x) => x.bytes))
  return (
    <section className="card rooms" aria-label={t('storage.byClient')}>
      {list.map((x) => (
        <Line key={x.client} room={x} most={most} measured={measured} />
      ))}
    </section>
  )
}

function Line({ room, most, measured }: { room: Room; most: number; measured: boolean }) {
  const { t, fmt } = useI18n()
  const { client, sessions, parts, bytes, free } = room
  const rows = [
    {
      ...{ id: 'sessions' as const, kind: 'sessions' as Kind, bytes: sessions.bytes, free: 0 },
      dirs: [] as string[],
      about: t('storage.sessions', { count: sessions.sessions }),
    },
    ...parts.map((p) => ({
      ...{ id: p.id, kind: kindOf(p.id), bytes: p.bytes, free: p.free, dirs: p.dirs },
      about: t('storage.files', { count: p.files }),
    })),
  ].sort((a, b) => b.bytes - a.bytes)
  const shares = kinds
    .map((kind) => ({
      kind,
      size: rows.filter((r) => r.kind === kind).reduce((n, r) => n + r.bytes, 0),
    }))
    .filter(({ size }) => size > bytes / 500)
  const canGo = (size: number) => size >= 1e6 && t('storage.canGo', { size: sizeOf(fmt, size) })
  return (
    <details data-client={client}>
      <summary className="roomLine">
        <span className="roomWho">
          <ClientLogo c={client} />
        </span>
        <b className="roomSize">{sizeOf(fmt, bytes)}</b>
        <span className="roomSplit">
          <span className="splits" style={{ width: Math.max(2, (100 * bytes) / most) + '%' }}>
            {shares.map(({ kind, size }) => (
              <i key={kind} data-kind={kind} style={{ flexGrow: size }} />
            ))}
          </span>
          <small>
            {shares.map(({ kind, size }) => (
              <span key={kind}>
                {t(`storage.kind_${kind}`)} <b>{sizeOf(fmt, size)}</b>
              </span>
            ))}
          </small>
        </span>
        <small className="roomFree">{measured ? canGo(free) : t('storage.measuring')}</small>
        <ChevronDown />
      </summary>
      <div className="roomMore">
        {rows.map((p) => (
          <div key={p.id} title={p.dirs.join('\n') || undefined}>
            <i data-kind={p.kind} />
            <span>{t(`storage.part_${p.id}`)}</span>
            <small>{p.about}</small>
            <small>{canGo(p.free)}</small>
            <b>{sizeOf(fmt, p.bytes)}</b>
          </div>
        ))}
      </div>
    </details>
  )
}
