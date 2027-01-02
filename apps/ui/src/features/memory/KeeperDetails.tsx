import {
  clientFacts,
  clients,
  type MemoryFile,
  type MemoryKeeper,
  type MemoryPlace,
} from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { ExternalLink, FileText, Globe } from 'lucide-react'
import { useState } from 'react'
import type { AppCtx } from '../../app/context'
import { CopyLine } from '../../components/CopyLine'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Facts } from '../../components/details/Facts'
import { Logo } from '../../components/Logo'
import { Meter } from '../../components/Meter'
import { Notice } from '../../components/Notice'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { names, ownText } from '../../lib/clients'
import { lastPart } from '../../lib/paths'
import { sizeOf } from '../storage/model'
import { keeperState } from './Keepers'
import { PlaceMark } from './MemoryGraph'
import { isEverywhere, placeName } from './model'

/** So many projects are shown at first. */
const first = 8

/** How one client remembers: in a few words, for which projects, and where. */
export function KeeperDetails({
  ctx,
  keeper: k,
  here,
  shares,
  wrote,
  places,
  chosen,
  pick,
  file,
  openFile,
}: {
  ctx: AppCtx
  keeper: MemoryKeeper
  /** Its program is on this computer. */
  here: boolean
  /** All clients write to one memory. */
  shares: boolean
  /** So many of the memories on the page are from it. */
  wrote: number
  places: MemoryPlace[]
  /** The place whose memories are shown. */
  chosen?: string
  /** Shows only the memories of a place. */
  pick?: (id: string) => void
  /** What it reads in all projects. */
  file?: MemoryFile
  openFile: (id: string) => void
}) {
  const { t, fmt } = useI18n()
  const [busy, setBusy] = useState(false),
    [problem, setProblem] = useState<Text>(''),
    [all, showAll] = useState(false)
  const { memory } = clientFacts[k.client],
    name = { client: names[k.client] }
  async function flip() {
    setBusy(true)
    setProblem('')
    await ctx
      .remember({ op: 'memorySwitch', client: k.client, on: !k.on })
      .catch((e) => setProblem(toText(e)))
    setBusy(false)
  }
  const own = places
    .flatMap((p) => (p.clients[k.client] ? [{ p, count: p.clients[k.client]! }] : []))
    // What counts everywhere stands below the projects.
    .sort((a, b) => +isEverywhere(a.p.id) - +isEverywhere(b.p.id) || b.count - a.count)
  const most = Math.max(...own.map((x) => x.count)),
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
      <p>{ownText(t, k.client, 'memory') ?? t('memory.keeperAbout', name)}</p>
      {shares && here && <p>{t('memory.keeperTogether', name)}</p>}
      {memory.command && here && !k.on && (
        <Notice kind="warn">{t('memory.turnOn', { command: memory.command, ...name })}</Notice>
      )}
      {memory.switches && here && (
        <label className="keepLine" data-client={k.client}>
          <span>
            <b>{t('memory.switch', name)}</b>
            <small>{t('memory.switchAbout', name)}</small>
          </span>
          <Toggle on={k.on} disabled={busy} label={t('memory.switch', name)} flip={() => void flip()} />
        </label>
      )}
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      <section>
        <h3>{t('memory.keeperPlace')}</h3>
        <CopyLine text={k.dir} copy={ctx.copy} />
        {own.length > 0 && (
          <ul className="memTree" data-client={k.client}>
            {own.slice(0, short ? first : own.length).map(({ p, count }) => (
              <li key={p.id}>
                <button
                  disabled={!pick}
                  aria-current={p.id === chosen || undefined}
                  data-tip={pick && t('memory.onlyPlace')}
                  onClick={() => pick?.(p.id === chosen ? '' : p.id)}
                >
                  {isEverywhere(p.id) ? <Globe /> : <PlaceMark id={p.id} />}
                  <span className="cut">{placeName(p, ctx.db, t)}</span>
                  <Meter value={count / most} client={k.client} />
                  <b>{fmt.number(count)}</b>
                </button>
              </li>
            ))}
          </ul>
        )}
        {short && (
          <button className="link" onClick={() => showAll(true)}>
            {t('memory.showAll')} ({fmt.number(own.length)})
          </button>
        )}
      </section>
      {file && (
        <section>
          <h3>{t('memory.files')}</h3>
          <div className="rowList">
            <button onClick={() => openFile(file.id)}>
              <FileText />
              <span>{lastPart(file.file)}</span>
              <small>{file.there ? sizeOf(fmt, file.bytes) : t('memory.fileNone')}</small>
            </button>
          </div>
        </section>
      )}
      <Facts
        rows={[
          [t('memory.keeperWrote'), fmt.number(wrote)],
          [t('memory.keeperCount'), fmt.number(k.count)],
          [t('memory.waits', name), k.waits > 0 && fmt.number(k.waits)],
          [t('memory.keeperSize'), sizeOf(fmt, k.bytes)],
          [t('memory.keeperLast'), k.at ? fmt.time(k.at) : t('memory.never')],
        ]}
      />
      {memory.page && (
        <a className="link" href={memory.page} target="_blank" rel="noreferrer">
          {t('memory.keeperGuide')}
          <ExternalLink />
        </a>
      )}
    </>
  )
}
