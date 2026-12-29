import type { Guides, MemoryPage } from '@fledgent/contracts'
import { FileText, Globe, ListTree, NotebookPen, Sprout } from 'lucide-react'
import type { AppCtx, Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { lastPart } from '../../lib/paths'
import { readers, shortName } from '../guides/model'
import { Base, BaseRow } from './Keepers'
import { KnownBy } from './KnownBy'
import { everywhere, type Opened } from './model'

/**
 * What a session in this place knows from its start: the titles of the notes, what counts everywhere,
 * the files with instructions, and what Fledgent has learned.
 */
export function Starts({
  ctx,
  page,
  project,
  opened,
  open,
  shown,
}: {
  ctx: AppCtx
  page: MemoryPage
  /** Only on the tab of a project. */
  project?: { ctx: Ctx; guides?: Guides }
  opened?: Opened
  open: (what: Opened) => void
  shown: boolean
}) {
  const { t, fmt } = useI18n()
  const { start: s, files, list } = page
  const a = project?.ctx.a
  const titles = list.filter((m) => m.reach === 'start').length,
    // Whichever ends first is what counts.
    part = s ? Math.max(s.lines / s.maxLines, s.bytes / s.maxBytes) : 0
  const rules = a ? a.policy.rules.length + a.policy.automatic.length : 0,
    skills = a?.policy.skills?.length ?? 0
  return (
    <Base id="starts" title={t('memory.start')} open={shown}>
      {s && (
        <BaseRow
          mark={<ListTree />}
          name={t('memory.startTitles', { count: titles })}
          about={t(part > 1 ? 'memory.startFull' : 'memory.startOpens', { client: names[s.client] })}
          chosen={opened?.kind === 'file' && opened.id === s.id}
          open={() => open({ kind: 'file', id: s.id })}
        >
          <span
            className="memFill"
            data-full={part > 1 || undefined}
            data-tip={t('memory.startUse', { lines: fmt.number(s.lines), max: fmt.number(s.maxLines) })}
          >
            <i style={{ width: Math.min(100, part * 100) + '%' }} />
          </span>
        </BaseRow>
      )}
      {page.place.id !== everywhere && page.all > 0 && (
        <BaseRow
          mark={<Globe />}
          name={t('memory.globalMany', { count: page.all })}
          about={t('memory.globalSame')}
          open={() => ctx.go('machineMemory', everywhere)}
        />
      )}
      {files.map((f) => (
        <BaseRow
          key={f.id}
          mark={<FileText />}
          name={lastPart(f.file)}
          about={
            f.there
              ? t('memory.fileRead', { clients: f.clients.map((c) => names[c]).join(', ') })
              : t('memory.fileNone')
          }
          chosen={opened?.kind === 'file' && opened.id === f.id}
          open={() => open({ kind: 'file', id: f.id })}
        >
          <KnownBy of={f.clients} />
        </BaseRow>
      ))}
      {a && (
        <BaseRow
          mark={<NotebookPen />}
          name={t('memory.alsoOwn')}
          about={a.policy.instructions?.split('\n')[0] || t('memory.alsoOwnNone')}
          chosen={opened?.kind === 'own'}
          open={() => open({ kind: 'own' })}
        />
      )}
      {project?.guides?.files
        // The notes are the list itself.
        .filter((f) => f.kind !== 'memory')
        .map((f) => (
          <BaseRow
            key={f.path}
            mark={<FileText />}
            name={shortName(f, t)}
            about={t(`guides.scope_${f.scope}`)}
            chosen={opened?.kind === 'guide' && opened.path === f.path}
            open={() => open({ kind: 'guide', path: f.path })}
          >
            <KnownBy of={readers(f)} />
          </BaseRow>
        ))}
      {rules + skills > 0 && (
        <BaseRow
          mark={<Sprout />}
          name={t('memory.alsoLearned')}
          about={[
            skills > 0 && t('memory.learnedSkills', { count: skills }),
            rules > 0 && t('memory.learnedRules', { count: rules }),
          ]
            .filter(Boolean)
            .join(' · ')}
          open={() => ctx.go('grown')}
        />
      )}
    </Base>
  )
}
