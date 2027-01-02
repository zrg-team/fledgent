import {
  clientFacts,
  clients,
  type Client,
  type Memory,
  type MemoryFull,
  type StoredSession,
} from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { Copy, ListPlus, Pencil, SquareTerminal, Trash2, TriangleAlert } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import type { AppCtx, Ctx } from '../../app/context'
import { CopyLine } from '../../components/CopyLine'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Facts } from '../../components/details/Facts'
import { Logo } from '../../components/Logo'
import { Notice } from '../../components/Notice'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { memory } from '../../services/api'
import { Composer, type PlaceItem } from './Composer'
import { kindIcons } from './kinds'
import { MemberActs } from './MemberActs'
import { MemberMemory } from './MemberMemory'
import { MemoryEditor, type Draft } from './MemoryEditor'
import { MemoryText } from './MemoryText'
import {
  able,
  below,
  inOrder,
  isCut,
  isLost,
  isStart,
  later,
  placeName,
  readerOf,
  writerOf,
} from './model'
import type { Made } from './tidy/model'
import { Versions } from './tidy/Versions'
import type { Used } from './use/model'
import { UseSection, withLink } from './use/UseSection'
import { useWriterName } from './Writer'

/** What somebody has begun to write stays until it is saved or given up, also when the panel closes. */
const drafts = new Map<string, Draft>()

/** One memory: what it says, who knows it, what it is connected with, and where it comes from. */
export function MemoryDetails({
  ctx,
  full,
  made,
  used,
  all,
  colors,
  here,
  places,
  open,
  openFile,
  openPlace,
  team,
  next,
  close,
}: {
  ctx: AppCtx
  full: MemoryFull
  /** What was improved in it lately. */
  made: Made[]
  /** How sessions use the memories of the page. */
  used?: Used
  all: readonly Memory[]
  /** Those of the dots on the graph. */
  colors?: ReadonlyMap<string, string>
  /** The clients on this computer. */
  here: readonly Client[]
  /** Where it can be moved to. */
  places: PlaceItem[]
  open: (id: string) => void
  /** Shows the file in which it stands among others. */
  openFile: (id: string) => void
  /** Shows only the memories of its place. Missing where they are what the page shows. */
  openPlace?: (id: string) => void
  /** The project, on whose tab a note of one member can be given to all of them. */
  team?: Ctx
  /** The memory that is read when this one is deleted: the next in the list, or else the one before it. */
  next?: string
  close: () => void
}) {
  const { t, fmt } = useI18n(),
    writerName = useWriterName()
  const card = full.card!,
    place = full.place!,
    { ways, whole } = full
  const [draft, setDraft] = useState(drafts.get(card.id)),
    [busy, setBusy] = useState(false),
    [problem, setProblem] = useState<Text>(''),
    [correcting, setCorrecting] = useState(false)
  /** On the graph, the memories that belong together are found again by their color. */
  const dyed = (id: string) => ({ '--k': colors?.get(id) }) as CSSProperties
  const Icon = kindIcons[card.kind],
    mark = (
      <span className="tile memDyed" style={dyed(card.id)}>
        <Icon />
      </span>
    )
  const text = full.text.trim(),
    kind = t(`memory.kind_${card.kind}`),
    // A long sentence has no title. What it is about stands there instead.
    cut = isCut(card.title, text),
    rest = below(card.title, text),
    near = [...full.links, ...full.back].filter((n, i, all) => all.findIndex((x) => x.id === n.id) === i)
  /** What a client wrote itself is corrected with a note that it works in later. */
  const writers = later(card.clients),
    corrects = able(writers, ways),
    writer = { client: names[writers[0] ?? card.clients[0]!] }

  function edit(next: Draft | undefined) {
    if (next) drafts.set(card.id, next)
    else drafts.delete(card.id)
    setDraft(next)
  }
  async function change(act: () => Promise<{ id: string | null }>) {
    setBusy(true)
    setProblem('')
    try {
      const { id } = await act()
      if (id && id !== card.id) open(id)
      return true
    } catch (e) {
      setProblem(toText(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  /** Saves it as it is, for others or in the list of notes. */
  const again = (wanted: readonly Client[]) =>
    void change(() =>
      ctx.remember({
        op: 'memorySave',
        ...{ item: card.id, seen: full.seen, place: card.place, kind: card.kind },
        ...{ title: card.title, text: full.text, clients: inOrder(wanted) },
      }),
    )
  /** Whoever reads it then also finds the other one. */
  const link = (name: string) =>
    void change(() =>
      ctx.remember({
        op: 'memorySave',
        ...{ item: card.id, seen: full.seen, place: card.place, kind: card.kind },
        // A title that is only the start of the text is made from it again.
        ...{
          title: isStart(card.title, text) ? undefined : card.title,
          text: withLink(full.text, name),
        },
        clients: card.clients,
      }),
    )
  async function save(d: Draft) {
    const saved = await change(() =>
      ctx.remember({
        op: 'memorySave',
        ...{ item: card.id, seen: d.seen, place: d.place, kind: d.kind },
        ...{ title: d.title.trim() || undefined, text: d.text, clients: card.clients },
        ...(d.search !== null && { search: d.search }),
      }),
    )
    if (saved) edit(undefined)
    // The next try is about the version that is there now.
    else edit({ ...d, seen: full.seen })
  }
  async function remove() {
    if (!(await change(() => ctx.remember({ op: 'memoryRemove', item: card.id, seen: full.seen }))))
      return
    if (next) open(next)
    else close()
  }
  if (draft)
    return (
      <>
        <DetailsTitle mark={mark} kind={card.title}>
          {t('memory.editTitle')}
        </DetailsTitle>
        <MemoryEditor
          full={full}
          draft={draft}
          // Its folder may be gone, and then nothing new can go there.
          places={
            places.some((p) => p.id === place.id)
              ? places
              : [{ id: place.id, name: placeName(place, ctx.db, t) }, ...places]
          }
          busy={busy}
          problem={problem}
          change={edit}
          leave={() => {
            edit(undefined)
            setProblem('')
          }}
          save={() => save(draft)}
        />
      </>
    )
  const button = (name: string, act: () => void, more = {}) => (
    <button className="btn" onClick={act} {...more}>
      <Pencil />
      {name}
    </button>
  )
  return (
    <>
      <DetailsTitle
        mark={mark}
        kind={
          <>
            {!cut && kind + ' · '}
            {openPlace ? (
              <button
                className="link"
                data-tip={t('memory.onlyPlace')}
                onClick={() => openPlace(place.id)}
              >
                {placeName(place, ctx.db, t)}
              </button>
            ) : (
              placeName(place, ctx.db, t)
            )}
          </>
        }
      >
        {cut ? kind : card.title}
      </DetailsTitle>
      {rest && <MemoryText full={full} text={rest} open={open} />}
      <div className="detailsActs">
        {card.edits
          ? button(t('memory.edit'), () =>
              edit({
                ...{ kind: card.kind, place: card.place, text: full.text.trimEnd(), seen: full.seen },
                ...{ title: isStart(card.title, text) ? '' : card.title, search: full.search },
              }),
            )
          : whole
            ? button(t('memory.editList'), () => openFile(whole))
            : corrects.length > 0 &&
              button(t('memory.correct'), () => setCorrecting(!correcting), {
                'aria-expanded': correcting,
              })}
        <button
          className="iconBtn line"
          aria-label={t('common.copy')}
          data-tip={t('common.copy')}
          onClick={() => ctx.copy(rest === text && !cut ? card.title + '\n\n' + text : text)}
        >
          <Copy />
        </button>
        {card.edits && (
          <button
            className="iconBtn line danger"
            aria-label={t('memory.remove')}
            data-tip={t('memory.remove')}
            disabled={busy}
            onClick={() => void remove()}
          >
            <Trash2 />
          </button>
        )}
      </div>
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      {!card.edits && <small>{whole ? t('memory.inList') : t('memory.readOnly', writer)}</small>}
      {correcting && (
        <Composer
          eager
          ctx={ctx}
          of={'correct ' + card.id}
          hint={t('memory.correctHint', writer)}
          place={card.place}
          here={corrects}
          only={corrects}
          saved={({ id }) => {
            setCorrecting(false)
            open(id)
          }}
        />
      )}
      {isLost(card) && (
        <div className="memLost">
          <TriangleAlert />
          <span>
            <b>{t('memory.lost')}</b>
            <small>{t('memory.reach_lost')}</small>
          </span>
          <button className="btn small" disabled={busy} onClick={() => again(card.clients)}>
            <ListPlus />
            {t('memory.putOnList')}
          </button>
        </div>
      )}
      {card.member ? (
        <section>
          <h3>{t('memory.known')}</h3>
          <MemberMemory id={card.member} project={ctx.db.agents.find((a) => a.id === card.place)} />
          {team && card.edits && (
            <div className="detailsActs">
              <MemberActs ctx={team} full={full} busy={busy} act={change} />
            </div>
          )}
        </section>
      ) : (
        <Readers full={full} here={here} busy={busy} change={again} />
      )}
      {used && (
        <UseSection {...{ used, full, all, colors, busy, open }} link={card.edits ? link : undefined} />
      )}
      {(near.length > 0 || full.missing.length > 0) && (
        <section>
          <h3>{t('memory.near')}</h3>
          <div className="picks">
            {near.map((n) => {
              const Icon = kindIcons[n.kind]
              return (
                <button
                  key={n.id}
                  style={dyed(n.id)}
                  data-tip={t(`memory.kind_${n.kind}`)}
                  onClick={() => open(n.id)}
                >
                  <Icon />
                  <span className="cut">{n.title}</span>
                </button>
              )
            })}
          </div>
          {full.missing.length > 0 && (
            <small>{t('memory.unwritten', { names: full.missing.join(', ') })}</small>
          )}
        </section>
      )}
      {made.length > 0 && (
        <section>
          <h3>{t('tidy.versions')}</h3>
          <Versions
            own
            list={made}
            busy={busy}
            undo={(token) => void change(() => ctx.remember({ op: 'memoryRestore', token }))}
            open={open}
          />
        </section>
      )}
      <section>
        <h3>{t('memory.facts')}</h3>
        <Facts
          rows={[
            [t('memory.writtenBy'), writerName(writerOf(card))],
            [t('memory.changed'), fmt.time(card.at)],
            [t('memory.searchField'), full.search],
            [t('memory.forPaths'), card.paths?.join(', ')],
            [
              t('memory.session'),
              full.session && <Session ctx={ctx} of={full.session} agent={place.agent} />,
            ],
          ]}
        />
        {[...new Set(full.copies.map((x) => x.file))].filter(Boolean).map((file) => (
          <CopyLine key={file} text={file} copy={ctx.copy} />
        ))}
      </section>
    </>
  )
}

/** Who knows it, and how it gets to each of them. A switch changes that. */
function Readers({
  full: { card, ways, whole, copies },
  here,
  busy,
  change,
}: {
  full: MemoryFull
  here: readonly Client[]
  busy: boolean
  change: (wanted: readonly Client[]) => void
}) {
  const { t } = useI18n()
  const { clients: known, edits, by = '', reach } = card!
  return (
    <section>
      <h3>{t('memory.known')}</h3>
      <ul className="rowList memReaders">
        {clients
          .filter((c) => known.includes(c) || here.includes(c))
          .map((c) => {
            const knows = known.includes(c),
              copy = copies.find((x) => x.clients.includes(c)),
              none = (ways[c]?.how ?? 'none') === 'none',
              name = { client: names[c] },
              reader = knows && readerOf(c, ways, known)
            // Somebody has to know it, and who reads the same file always does.
            const fixed =
              knows && known.length === 1
                ? t('memory.lastTip')
                : reader
                  ? t('memory.sharedTip', { client: names[reader] })
                  : ''
            const how = !knows
              ? t(none ? 'memory.way_none' : 'memory.notKnown')
              : copy?.how === 'later'
                ? t(copy.waits ? 'memory.how_later' : 'memory.how_laterDone', name)
                : copy?.how === 'helper'
                  ? t('memory.how_helper', { name: by })
                  : copy?.how === 'note' && reader
                    ? t('memory.how_together')
                    : copy && t(`memory.how_${copy.how}`, name)
            return (
              <li key={c} className="row" data-client={c} data-on={knows || undefined}>
                <Logo index={clients.indexOf(c)} />
                <span>
                  <b>{names[c]}</b>
                  <small>{how}</small>
                  {knows && clientFacts[c].memory.list && reach && reach !== 'lost' && (
                    <small>
                      {by && reach === 'start'
                        ? t('memory.reach_helper', { name: by })
                        : t(whole ? 'memory.reach_whole' : `memory.reach_${reach}`)}
                    </small>
                  )}
                </span>
                {edits && (
                  <span data-tip={fixed || undefined}>
                    <Toggle
                      on={knows}
                      disabled={busy || !!fixed || (!knows && (none || !here.includes(c)))}
                      label={names[c]}
                      flip={() => change(knows ? known.filter((x) => x !== c) : [...known, c])}
                    />
                  </span>
                )}
              </li>
            )
          })}
      </ul>
    </section>
  )
}

/** The session in which it was written. It is only looked for when somebody wants to see it. */
function Session({
  ctx,
  of: [client, key],
  agent,
}: {
  ctx: AppCtx
  of: [Client, string]
  agent: string | null
}) {
  const { t } = useI18n()
  const [state, set] = useState<'asking' | 'gone'>()
  async function show() {
    set('asking')
    let session: StoredSession | null
    try {
      session = await memory.session(client, key)
    } catch {
      session = null
    }
    if (!session) return set('gone')
    ctx.openStored(session, agent)
  }
  if (state === 'gone') return t('memory.sessionGone')
  return (
    <button className="link" disabled={state === 'asking'} onClick={() => void show()}>
      <SquareTerminal />
      {t('memory.sessionOpen')}
    </button>
  )
}
