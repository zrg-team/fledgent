import { type Client, clients, type StoredSession } from '@fledgent/contracts'
import { translateText, toText, type Text } from '@fledgent/i18n'
import { LoaderCircle } from 'lucide-react'
import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { ClientPicker } from '../../components/ClientPicker'
import { Logo } from '../../components/Logo'
import { Modal } from '../../components/Modal'
import { Notice } from '../../components/Notice'
import { SearchBox } from '../../components/shelf/SearchBox'
import { localizeSample } from '../../demo/localize'
import { useI18n } from '../../i18n/I18nProvider'
import { shortPath } from '../../lib/paths'
import { useClients } from '../../lib/useClients'
import { demo, storage } from '../../services/api'
import { keyOf, programOf, titleOf } from './model'
import { wanted } from './OutsideRow'

const page = 60
const day = 86400000

type Item = {
  name: string
  client: Client
  title: string
  about: string
  time: string
  group: string
  run: () => void
}

/**
 * Finds any session on this computer and goes on with it in the app. Only the part of the list
 * that is looked at is asked for, so thousands of sessions are no problem.
 */
export function BringIn({ ctx, close }: { ctx: Ctx; close: () => void }) {
  const { t, fmt } = useI18n()
  const { agents } = ctx.db
  const [text, setText] = useState(''),
    [client, setClient] = useState<Client>(),
    [found, setFound] = useState<StoredSession[]>([]),
    [total, setTotal] = useState<number>(),
    [count, setCount] = useState(page),
    [problem, fail] = useState<Text>(''),
    [at, setAt] = useState(0)
  const here = useClients([client])
  const rows = useRef<HTMLDivElement>(null),
    field = useRef<HTMLInputElement>(null)
  // An open dialog puts the keyboard on its first button.
  useEffect(() => field.current?.focus(), [])
  function search(text: string) {
    setText(text)
    setCount(page)
    setAt(0)
  }
  useEffect(() => {
    let current = true
    const timer = window.setTimeout(
      () =>
        storage
          .sessions({ text: text.trim() || undefined, client, own: true, sort: 'new', count })
          .then((x) => {
            if (!current) return
            setFound(demo ? localizeSample(x.list, t) : x.list)
            setTotal(x.total)
            fail('')
          })
          .catch((e) => current && fail(toText(e))),
      total === undefined ? 0 : 120,
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [text, client, count])

  const words = text.trim().toLowerCase()
  const outside = ctx.outside.list.filter(
    (x) =>
      (!client || x.client === client) &&
      [titleOf(x), x.dir, x.prompt].join(' ').toLowerCase().includes(words),
  )
  const go = (x: Parameters<typeof ctx.outside.bring>[0]) => {
    close()
    void ctx.outside.bring(x)
  }
  const placeOf = (agent: string | null | undefined, folder: string | null) =>
    agents.find((a) => a.id === agent)?.name ?? (folder ? shortPath(folder) : '')
  const now = Date.now()
  const items: Item[] = [
    ...outside.map((x) => ({
      name: keyOf(x),
      client: x.client,
      title: titleOf(x),
      about: [placeOf(x.agent, x.dir), programOf(x.app)].filter(Boolean).join(' · '),
      time: t(`terminals.mood_${x.state === 'unknown' ? 'open' : x.state}`),
      group: t('terminals.outside'),
      run: () => go(wanted(x)),
    })),
    ...found
      .filter((s) => !outside.some((x) => keyOf(x) === keyOf(s)))
      .map((s) => ({
        name: keyOf(s),
        client: s.client,
        title: s.title ?? s.prompt ?? t('running.untitled'),
        about: [
          placeOf(s.agent, s.folder ?? s.dir),
          s.packed && t('storage.packed'),
          !here.includes(s.client) && t('terminals.client_missing'),
        ]
          .filter(Boolean)
          .join(' · '),
        time: s.runs?.terminal ? t('terminals.isOpen') : fmt.time(s.used),
        group: t(
          now - s.used < day
            ? 'terminals.today'
            : now - s.used < 7 * day
              ? 'terminals.thisWeek'
              : now - s.used < 31 * day
                ? 'terminals.thisMonth'
                : 'terminals.olderOnes',
        ),
        run() {
          if (!s.runs?.terminal)
            return go({ client: s.client, key: s.key, title: s.title ?? '', dir: s.dir })
          close()
          ctx.openTerminal(s.runs.terminal)
        },
      })),
  ]
  const active = Math.min(at, items.length - 1)
  useEffect(() => {
    rows.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])
  function key(e: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key]
    if (step) {
      e.preventDefault()
      setAt(Math.max(0, Math.min(items.length - 1, active + step)))
    } else if (e.key === 'Enter' && items[active]) {
      e.preventDefault()
      items[active].run()
    }
  }
  return (
    <Modal title={t('terminals.bringIn')} close={close} name="bringDialog">
      <div className="tmBring" onKeyDown={key}>
        <div className="tmFind">
          <SearchBox
            ref={field}
            label={t('terminals.findSession')}
            placeholder={t('terminals.findSession')}
            value={text}
            change={search}
            clear={() => {
              search('')
              field.current?.focus()
            }}
          />
          <ClientPicker
            look="logos"
            label={t('common.client')}
            all={t('common.allClients')}
            // A session goes on in its own client, so that one has to be here.
            list={here}
            client={client}
            choose={(c) => {
              setClient(c)
              setAt(0)
            }}
          />
        </div>
        {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
        <div
          className="tmFound"
          ref={rows}
          onScroll={({ currentTarget: el }) => {
            const end = el.scrollHeight - el.scrollTop - el.clientHeight < 200
            // An answer holds 500 at most. Whoever looks for an older one can type a word of it.
            if (end && found.length === count && count < 480) setCount(count + page)
          }}
        >
          {items.map((x, i) => (
            <div key={x.name}>
              {x.group !== items[i - 1]?.group && <h3>{x.group}</h3>}
              <button
                className="tmHit"
                data-active={i === active}
                onMouseMove={() => i !== active && setAt(i)}
                onClick={x.run}
              >
                <Logo index={clients.indexOf(x.client)} />
                <span>
                  <b className="cut">{x.title}</b>
                  <small className="cut">{x.about}</small>
                </span>
                <time>{x.time}</time>
              </button>
            </div>
          ))}
          {!items.length && (
            <p className="tmQuiet">
              {total === undefined && !problem ? (
                <LoaderCircle className="turning" />
              ) : (
                t('terminals.noSession')
              )}
            </p>
          )}
        </div>
        <small>
          {t('terminals.bringInNote')}
          {!!total && ' ' + t('terminals.sessionCount', { count: total })}
        </small>
      </div>
    </Modal>
  )
}
