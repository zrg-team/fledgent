import { slug, type Client, type FoundFolder, type Machine } from '@fledgent/contracts'
import { ArrowRight, Download, FolderOpen, FolderPlus } from 'lucide-react'
import { useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { FolderPick } from '../../components/FolderPick'
import { SearchBox } from '../../components/shelf/SearchBox'
import { useI18n } from '../../i18n/I18nProvider'
import { names as clientNames } from '../../lib/clients'
import { projectHost } from '../../services/host'
import { canPick, folder as chooseFolder } from '../../services/api'
import { Places } from '../apps/Places'
import { beat, calm } from './calm'
import { burst } from './effects'
import { Folder } from './Folder'
import { Logos } from './Logos'
import { folderNames, useAbout } from './words'

/** A search is worth its place from here on. */
const many = 8
/** A folder that belongs to a project already. `same`: it is the folder of the project itself. */
export type Taken = { id: string; name: string; same: boolean }

/** The first page: a folder is taken from those in which clients have worked, or chosen. */
export function Open({
  got,
  install,
  tasks,
  folders,
  counts,
  machine,
  taken,
  choose,
  create,
  openProject,
  fail,
}: {
  /** The client that was installed just now. */
  got?: Client
  /** Asks which one to install. */
  install: () => void
  /** Folders on this computer in which clients have worked, the last one first. */
  folders?: FoundFolder[]
  /** How much differs in those that were compared already. */
  counts: Record<string, number>
  machine?: Machine
  tasks: (git?: boolean) => import('react').ReactNode
  taken?: Taken
  choose: (root: string) => void
  /** Makes a new folder in this one. */
  create: (folder: string, name: string, git: boolean) => void
  openProject: (id: string) => void
  fail: (problem: unknown) => void
}) {
  const { t, fmt } = useI18n()
  const { ago } = useAbout()
  const [making, make] = useState(false),
    [query, look] = useState(''),
    [typed, type] = useState('')
  const art = useRef<HTMLDivElement>(null)
  /** The folder window of the system. Whoever closes it has chosen nothing. */
  const picker = useRef<() => void>(null)
  const pickable = canPick || !!projectHost
  const browse = () =>
    projectHost
      ? picker.current?.()
      : chooseFolder().then(
          (next) => next && choose(next),
          () => fail(t('overview.noWindow')),
        )

  const names = useMemo(() => folderNames((folders ?? []).map((f) => f.path)), [folders])
  const wanted = query.trim().toLowerCase(),
    shown = (folders ?? [])
      .map((f, i) => ({ ...f, name: names[i]! }))
      .filter((f) => f.path.toLowerCase().includes(wanted))
  const turn = (e: PointerEvent) => turnTo(art.current, e)
  if (making) return <Making {...{ tasks, machine, create, turn, art, fail }} back={() => make(false)} />
  const nobody = machine && !machine.client && !got
  return (
    <div className="obTwo" data-page="open" onPointerMove={turn}>
      <div className="obSide">
        <header className="obHead">
          <h1>{t('setup.openTitle')}</h1>
          <p>
            {got
              ? t('setup.gotClient', { client: clientNames[got] })
              : t(nobody ? 'setup.noClient' : 'setup.openSub')}
          </p>
          {nobody && (
            <button className="btn small" onClick={install}>
              <Download />
              {t('setup.getOne')}
            </button>
          )}
        </header>
        <div className="obFolderAt" ref={art}>
          {pickable ? (
            <button aria-label={t('setup.choose')} onClick={() => void browse()}>
              <Folder bit={taken ? 'waiting' : 'wave'} />
            </button>
          ) : (
            <Folder bit={taken ? 'waiting' : 'wave'} />
          )}
        </div>
        {taken && (
          <p className="obTaken" role="status">
            {t(taken.same ? 'setup.seenProject' : 'setup.nearProject', { name: taken.name })}
            <button className="btn small" onClick={() => openProject(taken.id)}>
              {t('setup.open')}
            </button>
          </p>
        )}
        {projectHost && <projectHost.ProjectPicker pick={picker} choose={choose} />}
        {!pickable && (
          // A browser cannot say where a folder is.
          <form
            className="obCalled"
            onSubmit={(e) => {
              e.preventDefault()
              choose(typed.trim())
            }}
          >
            <FolderPick label={t('agents.folder')} path={typed} choose={type} failed={() => {}} />
          </form>
        )}
        {tasks()}
        <div className="obActs">
          <button
            className="btn primary obLarge"
            disabled={!pickable && !typed.trim()}
            onClick={() => (pickable ? void browse() : choose(typed.trim()))}
          >
            <FolderOpen />
            {t(pickable ? 'setup.choose' : 'setup.open')}
          </button>
          <button className="btn obLarge" onClick={() => make(true)}>
            <FolderPlus />
            {t('setup.fresh')}
          </button>
        </div>
      </div>
      {(!folders || folders.length > 0) && (
        <section className="obBox obFound" aria-busy={!folders}>
          <header>
            <h2>{t('setup.found')}</h2>
            {(folders?.length ?? 0) > many && (
              <SearchBox
                label={t('setup.search')}
                placeholder={t('setup.search')}
                value={query}
                change={look}
                clear={() => look('')}
              />
            )}
          </header>
          <div className="obPlaces">
            {shown.map((f) => {
              const count = counts[f.path]
              return (
                <button key={f.path} className="obPick" title={f.path} onClick={() => choose(f.path)}>
                  <Folder small />
                  <span className="mmName">
                    <b className="cut">{f.name}</b>
                    <small className="cut">
                      {f.sessions > 0 && t('setup.sessions', { count: f.sessions }) + ' · '}
                      {ago(f.used)}
                    </small>
                  </span>
                  {count !== undefined && (
                    <em data-some={count > 0 || undefined}>
                      {count
                        ? t('setup.mismatches', { count: fmt.number(count) })
                        : t('setup.noMismatches')}
                    </em>
                  )}
                  <Logos of={f.clients} />
                </button>
              )
            })}
            {!folders && [0, 1, 2, 3].map((i) => <span key={i} className="obPick obGhost" />)}
            {folders && !shown.length && (
              <p className="mmNone">{t('setup.noHit', { query: query.trim() })}</p>
            )}
          </div>
        </section>
      )}
    </div>
  )
}

/** The folder turns to the pointer, wherever it is on the page. */
function turnTo(art: HTMLElement | null, e: PointerEvent) {
  const box = art?.getBoundingClientRect()
  if (!art || !box || calm()) return
  const to = (at: number, middle: number, whole: number) =>
    Math.max(-1, Math.min(1, ((at - middle) / whole) * 2)).toFixed(2)
  art.style.setProperty('--tx', to(e.clientX, box.left + box.width / 2, innerWidth))
  art.style.setProperty('--ty', to(e.clientY, box.top + box.height / 2, innerHeight))
}

/** A new project gets its name, and the folder shows it. */
function Making({
  tasks,
  machine,
  art,
  turn,
  create,
  back,
  fail,
}: {
  machine?: Machine
  tasks: (git?: boolean) => import('react').ReactNode
  art: RefObject<HTMLDivElement | null>
  turn: (e: PointerEvent) => void
  create: (folder: string, name: string, git: boolean) => void
  back: () => void
  fail: (problem: unknown) => void
}) {
  const { t } = useI18n()
  const [name, rename] = useState(''),
    [chosen, move] = useState<string>(),
    [git, setGit] = useState(true),
    [going, leave] = useState(false)
  const places = projectHost
      ? [{ path: projectHost.projectFolder, projects: 0 }]
      : (machine?.places ?? []),
    place = chosen ?? places[0]?.path ?? '',
    noGit = !!machine && !machine.programs.git,
    good = slug.safeParse(name).success && !!place
  const all =
    !chosen || places.some((p) => p.path === chosen)
      ? places
      : [...places, { path: chosen, projects: 0 }]
  const browse = () =>
    chooseFolder().then(
      (next) => next && move(next),
      () => fail(t('overview.noWindow')),
    )
  async function go() {
    if (!good || going) return
    leave(true)
    burst(art.current, 'good', 30)
    await beat(320)
    create(place, name, git && !noGit)
  }
  return (
    <div className="obOpen" data-going={going || undefined} onPointerMove={turn}>
      <header className="obHead">
        <h1>{t('setup.nameTitle')}</h1>
        <p>{t('setup.nameSub')}</p>
      </header>
      <div className="obFolderAt" ref={art}>
        <Folder open={good} label={name} bit={good ? 'done' : 'thinking'} />
      </div>
      <form
        className="obCalled"
        onSubmit={(e) => {
          e.preventDefault()
          void go()
        }}
      >
        <input
          autoFocus
          className="obBig"
          aria-label={t('setup.nameTitle')}
          placeholder="trip-planner"
          value={name}
          maxLength={48}
          onChange={(e) => rename(e.target.value.toLowerCase().replace(/[\s_]+/g, '-'))}
        />
        <div className="obWhere">
          <span>{t('setup.inPlace')}</span>
          <Places places={all} folder={place} move={move} />
          {canPick && (
            <button type="button" className="btn small ghost" onClick={() => void browse()}>
              <FolderOpen />
              {t('setup.elsewhere')}
            </button>
          )}
        </div>
        <label className="obGit" title={noGit ? t('apps.gitMissing') : undefined}>
          <input
            type="checkbox"
            checked={git && !noGit}
            disabled={noGit}
            onChange={(e) => setGit(e.target.checked)}
          />
          {t('setup.git')}
        </label>
        {tasks(git && !noGit)}
        <div className="obActs">
          <button type="button" className="btn ghost obLarge" onClick={back}>
            {t('setup.back')}
          </button>
          <button className="btn primary obLarge" disabled={!good || going}>
            {t('setup.create')}
            <ArrowRight />
          </button>
        </div>
      </form>
    </div>
  )
}
