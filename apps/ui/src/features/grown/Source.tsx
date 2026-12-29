import { clients } from '@fledgent/contracts'
import { Check, FileText, ListChecks, MessagesSquare, Network, Sprout } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { sourceLines } from '../../lib/skills'
import type { Grown } from './model'

function Step({ icon, title, note }: { icon: ReactNode; title: string; note?: string }) {
  return (
    <li>
      <i>{icon}</i>
      <span>
        <b>{title}</b>
        {note && <small>{note}</small>}
      </span>
    </li>
  )
}

/** The way from the source to the profile, in the order it happened. */
export function Source({ ctx, g }: { ctx: Ctx; g: Grown }) {
  const { t, fmt } = useI18n()
  const { s } = g
  const { proof } = s
  const count = s.source_trajectories.length
  const ids = [...s.source_trajectories, ...(s.validation ?? [])]
  const from = clients
    .map((c) => ({ c, count: ids.filter((id) => id.startsWith(c + '-')).length }))
    .filter((x) => x.count)
  const work = [
    proof?.rounds && t('map.rounds', { count: proof.rounds }),
    proof?.changed && t('map.edits', { count: proof.changed }),
  ].filter(Boolean)
  return (
    <section className="grownPart">
      <h3>{t('grown.origin')}</h3>
      <ol className="grownPath">
        {g.fromDocument ? (
          <>
            <Step
              icon={<FileText />}
              title={s.file ?? t('common.document')}
              note={proof?.processed ? t('grown.usableLines', { count: proof.processed }) : undefined}
            />
            <Step
              icon={<ListChecks />}
              title={t('grown.keptLines', { count })}
              note={t('grown.lineNumbers', { lines: sourceLines(s) })}
            />
          </>
        ) : (
          <>
            <Step
              icon={<MessagesSquare />}
              title={t('common.sessions', { count: ids.length })}
              note={from.map((x) => names[x.c] + ' ' + fmt.number(x.count)).join(' · ')}
            />
            <Step
              icon={<Sprout />}
              title={t('grown.split', { train: count, check: s.validation?.length ?? 0 })}
              note={work.join(' · ')}
            />
          </>
        )}
        <Step
          icon={<Check />}
          title={
            proof?.appliedRev != null
              ? t(s.auto ? 'grow.addedIn' : 'grown.approvedIn', { rev: proof.appliedRev })
              : t(s.auto ? 'grow.tagHint' : 'grown.approved')
          }
          note={proof?.appliedAt ? fmt.time(proof.appliedAt) : t('map.approvalTimeMissing')}
        />
      </ol>
      <button className="link" onClick={() => ctx.openSkill(s)}>
        <Network size={15} />
        {t('grown.viewMap')}
      </button>
    </section>
  )
}
