import { clients } from '@fledgent/contracts'
import { GraduationCap, Sparkles } from 'lucide-react'
import { Grade } from '../../components/Grade'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { byUse, folderSkills, kitOf, suggested, usedHere } from '../../lib/kit'
import { inLine, ResourceRows } from './ResourceRows'
import { Section } from './Section'
import type { SupplyProps } from './Supplies'

const shownAtFirst = 4

/** The installed skills that the sessions of this folder used, and which client used them. */
export function KitSection({
  ctx,
  expanded,
  open,
  toggle,
  port,
  clean,
}: SupplyProps & {
  expanded: boolean
  /** Opens the dialog that takes skills away. */
  clean: (ids: string[]) => void
}) {
  const { t, fmt } = useI18n()
  const { a, go } = ctx
  const kit = kitOf(a)
  const all = folderSkills(kit).sort(byUse)
  const used = all.filter(usedHere)
  // Before the first count nothing is known about use, so the names alone are listed.
  const rows = kit.at && !expanded ? used : all
  const shown = expanded ? rows : rows.slice(0, shownAtFirst)
  const left = all.length - shown.length
  const waste = suggested(kit)
  return (
    <Section
      node="kit"
      icon={GraduationCap}
      title={t('map.kitTitle')}
      count={all.length}
      state={
        waste.length
          ? t('map.cleanUp', { count: waste.length })
          : inLine((used.length ? used : all).map((s) => s.name)) || t('map.kitFind')
      }
      asks={!!waste.length}
      open={open}
      toggle={toggle}
      port={port('kit', all.length ? 'agent' : 'agent~')}
    >
      <ResourceRows
        rows={shown.map((s) => ({
          key: s.id,
          name: s.name,
          title: s.description,
          mark: <Grade grade={s.grade} score={s.score} />,
          note: usedHere(s) && (
            <span title={t('map.kitUses', { count: s.use!.here })}>
              {clients.map(
                (c, i) =>
                  !!s.use!.clients[c] && (
                    <span key={c} title={names[c] + ' ×' + s.use!.clients[c]}>
                      <Logo index={i} />
                    </span>
                  ),
              )}
              ×{fmt.number(s.use!.here)}
            </span>
          ),
        }))}
        hint={
          !all.length
            ? t('map.kitFind')
            : !kit.at
              ? t(ctx.reading === 'checkSkills' ? 'map.kitCounting' : 'map.kitUncounted')
              : left > 0
                ? t('map.moreSkills', { count: left })
                : undefined
        }
        open={() => (all.length ? go('skills') : go('skills', 'discover'))}
      >
        {!!waste.length && (
          <button className="nodeLine isAsking" onClick={() => clean(waste.map((s) => s.id))}>
            <Sparkles />
            <span>{t('map.cleanUp', { count: waste.length })}</span>
          </button>
        )}
      </ResourceRows>
    </Section>
  )
}
