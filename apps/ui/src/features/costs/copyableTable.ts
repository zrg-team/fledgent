import type { UsageRow } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { names } from '../../lib/clients'
import { placeOf } from './model'

/** A spreadsheet reads these as a formula, also in a folder or model name. */
const safe = (v: string) => (/^[=+@-]/.test(v) ? "'" + v : v)

/** Every row with its day, in the form that spreadsheets accept from the clipboard. */
export function copyableTable(rows: UsageRow[], placeName: (place: string) => string, t: Translator) {
  const table = [
    [
      t('costs.columnDay'),
      t('costs.folder'),
      t('common.client'),
      t('common.model'),
      t('costs.usedBy'),
      t('costs.calls'),
      t('costs.input'),
      t('costs.output'),
      t('costs.cacheRead'),
      t('costs.cacheWrite'),
      t('costs.columnReported'),
      t('costs.columnEstimated'),
      t('costs.columnUnknown'),
    ],
    ...rows.map((r) => [
      r.day,
      safe(r.folder ?? placeName(placeOf(r))),
      names[r.client],
      safe(r.model),
      t(`costs.part_${r.part}`),
      r.calls,
      r.input,
      r.output,
      r.read,
      r.write,
      r.kind === 'reported' ? r.usd : '',
      r.kind === 'estimated' ? r.usd : '',
      r.kind === 'unknown' ? r.calls : 0,
    ]),
  ]
  return table.map((row) => row.join('\t')).join('\n')
}
