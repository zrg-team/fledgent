import { clients, type Client } from '@fledgent/contracts'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { able, inOrder, readerOf, wayText, type Ways } from './model'

/** Who should know it, each in its color. A client that has no place for it can not be chosen, and says why. */
export function Audience({
  ways,
  here,
  chosen,
  change,
}: {
  ways?: Ways
  /** The clients on this computer. */
  here: readonly Client[]
  chosen: readonly Client[]
  change: (chosen: Client[]) => void
}) {
  const { t } = useI18n()
  const all = inOrder([...here, ...chosen])
  // The only one there is knows it in any case.
  if (all.length < 2) return null
  return (
    <div className="memWho" role="group" aria-label={t('memory.forWhom')}>
      {all.map((c) => {
        // Only the one that knows it already can be there without its program.
        const missing = !here.includes(c),
          none = !able([c], ways).length,
          fixed = readerOf(c, ways, chosen),
          // Somebody has to know it.
          last = chosen.length === 1 && chosen[0] === c
        const on = chosen.includes(c),
          way = ways?.[c]
        const why = missing
          ? t('memory.way_missing')
          : none
            ? t('memory.way_none')
            : fixed
              ? t('memory.sharedTip', { client: names[fixed] })
              : way && wayText(t, way)
        return (
          <button
            type="button"
            key={c}
            data-client={c}
            aria-pressed={on}
            aria-disabled={missing || none || !!fixed || last || undefined}
            aria-label={names[c]}
            data-tip={why ? names[c] + ': ' + why : names[c]}
            onClick={() => {
              if (missing || none || fixed || last) return
              change(on ? chosen.filter((x) => x !== c) : [...chosen, c])
            }}
          >
            <Logo index={clients.indexOf(c)} />
            <span>{names[c]}</span>
          </button>
        )
      })}
    </div>
  )
}
