import { clients, type Client, type Skill } from '@fledgent/contracts'
import { ChevronDown, FileText, Files, FolderOpen } from 'lucide-react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { Logo } from '../../components/Logo'
import { SessionCount } from '../../components/SessionCount'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { cameFrom, docFile, sessionClients } from '../../lib/skills'
import { commandList } from './graph'
import type { Opened, SectionId } from './sections'

/** The folder and the name are enough to know a place in the overview. */
const brief = (place: string) => place.split(/[\\/]/).slice(-2).join('/')

/** What the agent learns from: the sessions of each client, and its documents. */
export function Sources({
  ctx,
  expanded,
  opened,
  toggle,
  port,
  source,
  documentSource,
  lineage,
}: {
  ctx: Ctx
  expanded: boolean
  opened: Opened
  toggle: (id: SectionId) => void
  port: Port
  source: (c: Client) => void
  documentSource: (key: string) => void
  lineage: (s: Skill) => void
}) {
  const { t, fmt } = useI18n()
  const { a, go } = ctx
  const skills = a.policy.skills ?? [],
    said = [...a.pending, ...a.policy.rules],
    commands = commandList(a)
  const to = (list: Skill[]) => list.map((s) => 'skill-' + s.name)
  /** Where the sessions of one client lead: its skills, the draft and what was learned. */
  function outOf(c: Client) {
    const from = [...(a.trial?.train ?? []), ...(a.trial?.validation ?? [])]
    const own = skills.filter((s) => sessionClients(s).includes(c))
    const spoke = said.some((n) => cameFrom(n.sessions, c))
    // A closed part shows no skills, so the wires end at the part itself.
    return [
      ...(opened.has('sessions') ? to(own) : []),
      cameFrom(from, c) || a.trial?.examples.some((e) => e.client === c) ? 'draft' : '',
      a.scan.totals[c] ? (own.length || spoke ? 'learn' : 'learn~') : '',
      commands.some((n) => cameFrom(n.sessions, c)) ? 'commands' : '',
    ].join(' ')
  }
  const learned = skills.filter((s) => s.origin === 'resource')
  const draft = a.trial?.mode === 'resource' ? a.trial.skill : undefined
  const files = [...new Set([...learned, ...(draft ? [draft] : [])].flatMap((s) => docFile(s) ?? []))]
  /** Added files and folders. A file that already taught a skill has its own row. */
  const places = a.documents?.sources ?? [],
    added = places.filter((s) => !files.includes(s.path)),
    listed = expanded ? added : added.slice(0, 4),
    taught = learned.length > 0,
    read = Object.keys(a.documents?.files ?? {}).length,
    open = opened.has('documents') && files.length + added.length > 0
  return (
    <>
      <div className="node" data-move="clients">
        {clients.map((c, i) => (
          <button key={c} className="nodeRow" {...port(c, outOf(c))} onClick={() => source(c)}>
            <Logo index={i} />
            <span>
              <b className="cut">{names[c]}</b>
              {expanded && (
                <small>
                  {t('map.conventionCount', {
                    count: said.filter((n) => cameFrom(n.sessions, c)).length,
                  })}
                </small>
              )}
            </span>
            <em>
              <SessionCount count={a.scan.totals[c]} reading={ctx.firstRead} short />
            </em>
          </button>
        ))}
      </div>
      <div className="node" data-move="documents">
        <button
          className="nodeRow"
          {...port('files', open ? '' : taught ? 'docs' : 'docs~')}
          aria-expanded={open}
          onClick={() => toggle('documents')}
        >
          <Files />
          <span>
            <b className="cut">{t('grown.documents')}</b>
          </span>
          <em title={t('documents.files', { count: read })}>{fmt.number(read)}</em>
          {files.length + added.length > 0 && <ChevronDown />}
        </button>
        {open &&
          files.map((file) => {
            const rows = learned.filter((s) => docFile(s) === file)
            const out = [
              ...to(rows),
              draft && docFile(draft) === file ? 'draft' : '',
              places.some((s) => s.path === file) ? 'docs' : '',
            ]
            return (
              <button
                key={file}
                className="nodeRow nodeSub"
                title={file}
                {...port('file-' + file, out.join(' '))}
                onClick={() =>
                  !rows.length
                    ? go('studio')
                    : rows.length === 1
                      ? lineage(rows[0])
                      : documentSource(file)
                }
              >
                <FileText />
                <span>
                  <span className={expanded ? '' : 'cut'}>{expanded ? file : brief(file)}</span>
                  {expanded && (
                    <small>
                      {rows
                        .map((s) => s.source_trajectories.map((v) => v.split('#').at(-1)).join(', '))
                        .join(' · ')}
                    </small>
                  )}
                </span>
                <em title={t('map.skillCount', { count: rows.length })}>{fmt.number(rows.length)}</em>
              </button>
            )
          })}
        {open &&
          listed.map((s) => (
            <button
              key={s.path}
              className="nodeRow nodeSub"
              title={s.path}
              {...port('place-' + s.path, taught || a.documents?.drafts.length ? 'docs' : 'docs~')}
              onClick={() => go('documents')}
            >
              {s.folder ? <FolderOpen /> : <FileText />}
              <span className={expanded ? '' : 'cut'}>{expanded ? s.path : brief(s.path)}</span>
            </button>
          ))}
        {open && added.length > listed.length && (
          <button className="nodeRow nodeSub" onClick={() => go('documents')}>
            {t('map.moreItems', { count: added.length - listed.length })}
          </button>
        )}
      </div>
      {expanded && (
        <small className="nodeNote">{t('map.lastScan', { time: fmt.time(a.scan.at) })}</small>
      )}
    </>
  )
}
