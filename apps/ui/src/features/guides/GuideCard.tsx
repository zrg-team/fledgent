import { clients, type Client, type GuideFile, type Guides } from '@fledgent/contracts'
import { FileText, ScrollText } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Brand } from '../../components/Brand'
import type { Port } from '../../components/canvas/useBoard'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { ownGuide, readers, shortName, usualNames, without } from './model'

const shownAtFirst = 4
type To = (c: Client, works: boolean | undefined) => string

/** What a session knows before the first request: the text of Fledgent, and the files of each client. */
export function GuideCard({
  ctx,
  guides,
  expanded,
  port,
  to,
  open,
}: {
  ctx: Ctx
  /** Missing while they are looked for. */
  guides?: Guides
  expanded: boolean
  port: Port
  /** The way to a client, for the wires. */
  to: To
  open: (key: string) => void
}) {
  const { t, fmt } = useI18n()
  const { a } = ctx
  const [all, showAll] = useState(false)
  const files = guides?.files ?? [],
    shown = expanded || all ? files : files.slice(0, shownAtFirst),
    more = files.length - shown.length
  const empty = guides ? without(a, guides) : []
  return (
    <div className="node" data-move="guides">
      <div className="nodeHead isQuiet">
        <ScrollText />
        <strong>{t('guides.title')}</strong>
        <em>{guides ? 1 + files.length : ''}</em>
      </div>
      <button
        className="guideRow isOwn"
        {...port(
          'guide-' + ownGuide,
          clients.map((c) => to(c, a.profiles[c].state === 'ready')).join(' '),
        )}
        onClick={() => open(ownGuide)}
      >
        <Brand />
        <span className="guideName">
          <b className="cut">{t('guides.own')}</b>
          <small className="cut">
            {a.policy.instructions ? a.policy.instructions.split('\n')[0] : t('guides.ownEmpty')}
          </small>
        </span>
      </button>
      {shown.map((f) => (
        <GuideRow key={f.path} f={f} expanded={expanded} port={port} to={to} open={open} />
      ))}
      {more > 0 && (
        <button className="guideRow isMore" onClick={() => showAll(true)}>
          {t('guides.more', { count: more })}
        </button>
      )}
      {!guides ? (
        <small className="nodeNote">{t('common.reading')}</small>
      ) : (
        !!empty.length && (
          <small className="nodeNote">
            {empty.length === clients.length || !files.some((f) => f.scope === 'project')
              ? t('guides.none', { files: fmt.list(usualNames, 'or') })
              : t('guides.without', {
                  clients: empty.map((c) => names[c]).join(', '),
                })}
          </small>
        )
      )}
    </div>
  )
}

function GuideRow({
  f,
  expanded,
  port,
  to,
  open,
}: {
  f: GuideFile
  expanded: boolean
  port: Port
  to: To
  open: (key: string) => void
}) {
  const { t } = useI18n()
  const who = readers(f)
  return (
    <button
      className="guideRow"
      title={f.label}
      {...port('guide-' + f.path, who.map((c) => to(c, true)).join(' '))}
      onClick={() => open(f.path)}
    >
      <FileText />
      <span className="guideName">
        <span className="cut">{shortName(f, t)}</span>
        {expanded && <small className="cut">{t(`guides.scope_${f.scope}`)}</small>}
      </span>
      <em
        title={t('guides.readBy', {
          clients: who.map((c) => names[c]).join(', '),
        })}
      >
        {who.map((c) => (
          <Logo key={c} index={clients.indexOf(c)} />
        ))}
      </em>
    </button>
  )
}
