import {
  type Client,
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
import { names } from '../../lib/clients'
import { lastPart } from '../../lib/paths'
import { sizeOf } from '../storage/model'
import { keeperState } from './Keepers'
import { PlaceMark } from './MemoryGraph'
import { isEverywhere, placeName } from './model'

const pages: Record<Client, string> = {
  claude: 'https://code.claude.com/docs/en/memory',
  codex: 'https://learn.chatgpt.com/docs/customization/memories',
  opencode: 'https://opencode.ai/v2/docs/instructions/',
}
/** So many projects are shown at first. */
const first = 8

/** How one client remembers: in a few words, for which projects, and where. */
export function KeeperDetails({
  ctx,
  keeper: k,
  here,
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
  async function flip() {
    setBusy(true)
    setProblem('')
    await ctx.remember({ op: 'memoryCodex', on: !k.on }).catch((e) => setProblem(toText(e)))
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
        kind={t(keeperState(k, here))}
      >
        {names[k.client]}
      </DetailsTitle>
      <p>{t(`memory.keeperAbout_${k.client}`)}</p>
      {k.client === 'claude' && here && !k.on && <Notice kind="warn">{t('memory.claudeOff')}</Notice>}
      {k.client === 'codex' && here && (
        <label className="keepLine" data-client="codex">
          <span>
            <b>{t('memory.codexSwitch')}</b>
            <small>{t('memory.codexSwitchAbout')}</small>
          </span>
          <Toggle on={k.on} disabled={busy} label={t('memory.codexSwitch')} flip={() => void flip()} />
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
          [t('memory.keeperCount'), fmt.number(k.count)],
          [t('memory.waits'), k.waits > 0 && fmt.number(k.waits)],
          [t('memory.keeperSize'), sizeOf(fmt, k.bytes)],
          [t('memory.keeperLast'), k.at ? fmt.time(k.at) : t('memory.never')],
        ]}
      />
      <a className="link" href={pages[k.client]} target="_blank" rel="noreferrer">
        {t('memory.keeperGuide')}
        <ExternalLink />
      </a>
    </>
  )
}
