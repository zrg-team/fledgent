import { type Client, clients } from '@fledgent/contracts'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { Logo } from '../Logo'
import { Meter } from '../Meter'

/** The share of each client. A click narrows the whole page to one of them, and back. */
export function ByClient({
  values,
  show,
  chosen,
  pick,
}: {
  /** In the order of `clients`. */
  values: number[]
  show: (value: number, i: number) => string
  chosen?: Client
  pick: (client?: Client) => void
}) {
  const { t, fmt } = useI18n()
  const all = values.reduce((n, v) => n + v, 0) || 1
  return (
    <section className="byClient" data-chosen={!!chosen || undefined}>
      <h2>{t('report.byClient')}</h2>
      {clients.map(
        (c, i) =>
          (values[i] > 0 || chosen === c) && (
            <button
              key={c}
              aria-pressed={chosen === c}
              data-tip={t(chosen === c ? 'common.allClients' : 'report.onlyClient', {
                client: names[c],
              })}
              onClick={() => pick(chosen === c ? undefined : c)}
            >
              <Logo index={i} />
              <span>{names[c]}</span>
              <small>{fmt.percent(values[i] / all)}</small>
              <b>{show(values[i], i)}</b>
              <Meter value={values[i] / all} client={c} />
            </button>
          ),
      )}
    </section>
  )
}
