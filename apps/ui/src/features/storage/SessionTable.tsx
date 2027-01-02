import { clients, type SessionFilter, type StoredPage, type StoredSession } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  LogIn,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { AppCtx } from '../../app/context'
import { Chip } from '../../components/Chip'
import { Logo } from '../../components/Logo'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { useKept } from '../../lib/kept/kept'
import { useLocal } from '../../lib/useLocal'
import { storage } from '../../services/api'
import { ConfirmRemove } from './ConfirmRemove'
import { pick, pickAll, type Picked, placeOf, sizeOf } from './model'

const size = 50
type Sort = 'size' | 'new' | 'old'

/** The sessions themselves, one page at a time, and what can be done with those that are marked. */
export function SessionTable({
  ctx,
  filter,
  placeName,
  changed,
}: {
  ctx: AppCtx
  filter: SessionFilter
  /** Absent when all are of one project. */
  placeName?: (place: string) => string
  /** Something else than before means that the list has to be read again. */
  changed: unknown
}) {
  const { t, fmt } = useI18n()
  const [sort, setSort] = useState<Sort>('size'),
    [from, setFrom] = useState(0),
    [read, setRead] = useState<StoredPage>(),
    [problem, fail] = useState<Text>(''),
    [picked, setPicked] = useState<Picked>(),
    [removing, setRemoving] = useState<Picked>()
  const top = useRef<HTMLDivElement>(null)
  const about = JSON.stringify(filter),
    { agent } = filter,
    first = about === JSON.stringify({ agent }) && sort === 'size' && !from
  const { value: kept, keep } = useKept('largest', first ? (agent ?? '') : undefined)
  // Letters that are typed fast ask only once.
  const typed = useRef(filter.text)
  useEffect(() => {
    if (typed.current === filter.text) return
    typed.current = filter.text
    setFrom(0)
    setPicked(undefined)
  }, [filter.text])
  useEffect(() => {
    let current = true
    const timer = window.setTimeout(
      () =>
        storage
          .sessions({ ...filter, sort, from, count: size })
          .then((page) => {
            if (!current) return
            // The last page can be gone after a change.
            if (!page.list.length && page.total)
              return setFrom(Math.floor((page.total - 1) / size) * size)
            setRead(page)
            if (first) keep(page)
            fail('')
          })
          .catch((e) => current && fail(toText(e))),
      read ? 90 : 0,
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [about, sort, from, changed])

  const found = useLocal(kept ?? read)
  const list = found?.list ?? [],
    total = found?.total ?? 0,
    free = list.filter((s) => !s.runs)
  const isPicked = (s: StoredSession) => !!picked?.ids.has(s.id)
  function toggle(rows: StoredSession[], on: boolean) {
    // After "all" only this page is known row by row, so the others are no longer marked.
    const next = new Map(picked?.rows ?? (picked ? free.map((s) => [s.id, s]) : []))
    for (const s of rows)
      if (on) next.set(s.id, s)
      else next.delete(s.id)
    setPicked(pick(next))
  }
  async function everything() {
    try {
      setPicked(pickAll(await storage.ids(filter)))
    } catch (e) {
      fail(toText(e))
    }
  }
  async function change(act: 'pack' | 'unpack' | 'remove', { ids }: Pick<Picked, 'ids'>) {
    setPicked(undefined)
    setRemoving(undefined)
    await ctx.submit({ op: 'storageChange', act, ids: [...ids] })
  }
  const pageFull = free.length > 0 && free.every(isPicked)
  const head = (id: 'time' | 'size', label: string) => {
    const mine = id === 'size' ? sort === 'size' : sort !== 'size'
    return (
      <th
        scope="col"
        data-from={id === 'time' ? 'm' : undefined}
        aria-sort={!mine ? 'none' : sort === 'old' ? 'ascending' : 'descending'}
      >
        <button
          onClick={() => {
            setSort(id === 'size' ? 'size' : sort === 'new' ? 'old' : 'new')
            setFrom(0)
          }}
        >
          {label}
          {mine && (sort === 'old' ? <ArrowUp /> : <ArrowDown />)}
        </button>
      </th>
    )
  }
  return (
    <>
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      <div className="card table sessionTable" ref={top}>
        <table>
          <thead>
            <tr>
              <th scope="col">
                <span className="pickLine">
                  <input
                    type="checkbox"
                    aria-label={t('storage.pickPage')}
                    data-tip={t('storage.pickPage')}
                    checked={pageFull}
                    disabled={!free.length}
                    onChange={() => toggle(free, !pageFull)}
                  />
                  {t('storage.session')}
                </span>
              </th>
              {head('time', t('storage.lastUsed'))}
              {head('size', t('storage.size'))}
              <th scope="col">
                <span className="hide">{t('storage.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id} data-on={isPicked(s)}>
                <td>
                  <label className="pickLine">
                    <input
                      type="checkbox"
                      checked={isPicked(s)}
                      disabled={!!s.runs}
                      onChange={(e) => toggle([s], e.target.checked)}
                    />
                    <span className="tile">
                      <Logo index={clients.indexOf(s.client)} />
                    </span>
                    <span className="shelfName">
                      <b className="cut" title={s.prompt ?? undefined}>
                        {s.title ?? s.prompt ?? t('running.untitled')}
                      </b>
                      <small className="cut">
                        {[
                          placeName?.(placeOf(s)),
                          s.branch,
                          s.agents > 0 && t('storage.subAgents', { count: s.agents }),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </span>
                    {s.runs && <Chip tone="good">{t('running.state_unknown')}</Chip>}
                    {s.packed && <Chip>{t('storage.packed')}</Chip>}
                    {s.helper && <Chip>{t('storage.automatic')}</Chip>}
                  </label>
                </td>
                <td data-from="m">{fmt.time(s.used)}</td>
                <td>
                  <b>{sizeOf(fmt, s.bytes)}</b>
                  {s.packed && <small>{t('storage.was', { size: sizeOf(fmt, s.full) })}</small>}
                </td>
                <td>
                  <span className="rowActs">
                    {!s.helper && (
                      <button
                        className="iconBtn small"
                        data-tip={t(s.runs?.terminal ? 'terminals.open' : 'storage.openHere')}
                        aria-label={t(s.runs?.terminal ? 'terminals.open' : 'storage.openHere')}
                        disabled={ctx.outside.moving.size > 0}
                        onClick={() =>
                          s.runs?.terminal
                            ? ctx.openTerminal(s.runs.terminal)
                            : ctx.outside.bring({
                                ...{ client: s.client, key: s.key, dir: s.dir },
                                title: s.title ?? '',
                              })
                        }
                      >
                        <LogIn />
                      </button>
                    )}
                    <button
                      className="iconBtn small danger"
                      data-tip={t('storage.remove')}
                      aria-label={t('storage.remove')}
                      disabled={!!s.runs || ctx.working}
                      onClick={() => setRemoving(pick(new Map([[s.id, s]])))}
                    >
                      <Trash2 />
                    </button>
                  </span>
                </td>
              </tr>
            ))}
            {found && !list.length && (
              <tr>
                <td colSpan={4} className="tableNote">
                  {t('storage.noMatch')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {total > size && (
        <div className="pager">
          <small>
            {t('storage.range', {
              from: fmt.number(from + 1),
              to: fmt.number(from + list.length),
              total: fmt.number(total),
            })}
          </small>
          {[
            { step: -size, Icon: ChevronLeft, label: t('storage.previous'), able: from > 0 },
            { step: size, Icon: ChevronRight, label: t('storage.next'), able: from + size < total },
          ].map(({ step, Icon, label, able }) => (
            <button
              key={step}
              className="iconBtn line"
              aria-label={label}
              data-tip={label}
              disabled={!able}
              onClick={() => {
                setFrom(from + step)
                top.current?.scrollIntoView({ block: 'start' })
              }}
            >
              <Icon />
            </button>
          ))}
        </div>
      )}
      {picked && (
        <div className="pickBar" role="status" data-foot>
          <span>
            <b>{t('storage.picked', { count: picked.ids.size })}</b> · {sizeOf(fmt, picked.bytes)}
            {pageFull && picked.rows && total > picked.ids.size && (
              <button className="link" onClick={() => void everything()}>
                {t('storage.pickAll', { count: total })}
              </button>
            )}
          </span>
          {picked.packed > 0 && (
            <button
              className="btn small"
              disabled={ctx.working}
              onClick={() => change('unpack', picked)}
            >
              <ArchiveRestore />
              {t('storage.unpack')}
            </button>
          )}
          <button
            className="btn small"
            disabled={ctx.working || !picked.packs}
            data-tip={picked.packs ? undefined : t('storage.nothingToPack')}
            onClick={() => change('pack', picked)}
          >
            <Archive />
            {t('storage.pack')}
          </button>
          <button
            className="btn small danger"
            disabled={ctx.working}
            onClick={() => setRemoving(picked)}
          >
            <Trash2 />
            {t('storage.removeSome')}
          </button>
          <button
            className="iconBtn small"
            aria-label={t('storage.pickNone')}
            data-tip={t('storage.pickNone')}
            onClick={() => setPicked(undefined)}
          >
            <X />
          </button>
        </div>
      )}
      {removing && (
        <ConfirmRemove
          picked={removing}
          close={() => setRemoving(undefined)}
          remove={() => change('remove', removing)}
          pack={removing.packs > 0 ? () => change('pack', removing) : undefined}
        />
      )}
    </>
  )
}
