import { Numbers } from '../../components/shelf/Numbers'
import { useI18n } from '../../i18n/I18nProvider'
import { money, type Totals } from './model'

export function CostSummary({ spend }: { spend: Totals }) {
  const { t, fmt } = useI18n()
  const { input, output, read, write, calls, unknown, tokens } = spend
  const given = input + read + write
  return (
    <Numbers
      name=""
      items={[
        {
          name: t(unknown ? 'costs.knownCost' : 'costs.totalCost'),
          value: money(fmt, spend),
          note:
            calls > unknown
              ? t('costs.costSplit', {
                  reported: fmt.usd(spend.reported),
                  estimated: fmt.usd(spend.estimated),
                })
              : t('costs.noPrice'),
        },
        {
          name: t('costs.totalTokens'),
          value: (
            <span data-tip={t('costs.tokens', { tokens: fmt.number(tokens) })}>
              {fmt.compact(tokens)}
            </span>
          ),
          note: t('costs.inOut', { input: fmt.compact(input), output: fmt.compact(output) }),
        },
        {
          name: t('costs.fromCache'),
          value: given ? fmt.percent(read / given) : '—',
          note: t('costs.readWrite', { read: fmt.compact(read), write: fmt.compact(write) }),
        },
        {
          name: t('costs.callsWithData'),
          value: fmt.number(calls),
          note: t('costs.callsWithCost', { count: calls - unknown }),
        },
      ]}
    />
  )
}
