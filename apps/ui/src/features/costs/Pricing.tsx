import type { Client, Price } from '@fledgent/contracts'
import { useId, useState } from 'react'
import type { AppCtx } from '../../app/context'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { mkey } from './model'

const rateFields = [
  ['input', 'costs.input'],
  ['output', 'costs.output'],
  ['read', 'costs.cacheRead'],
  ['write', 'costs.cacheWrite'],
] as const

export function Pricing({
  ctx,
  options,
  prices,
  start,
  close,
}: {
  ctx: AppCtx
  options: { client: Client; model: string }[]
  /** Reference prices for the models that have one. */
  prices: Price[]
  start: string
  /** `saved` is true when a price changed. */
  close: (saved?: boolean) => void
}) {
  const { t } = useI18n()
  const [key, choose] = useState(start),
    form = useId()
  const option = options.find((x) => mkey(x) === key) || options[0]
  const custom = ctx.db.rates?.find((r) => mkey(r) === mkey(option))
  const rate = custom ?? prices.find((r) => mkey(r) === mkey(option))
  return (
    <Modal title={t('costs.pricesTitle')} close={close}>
      <form
        id={form}
        className="form"
        onSubmit={async (e) => {
          e.preventDefault()
          const values = new FormData(e.currentTarget)
          const price: Price = {
            client: option.client,
            model: option.model,
            input: 0,
            output: 0,
            read: 0,
            write: 0,
          }
          for (const [k] of rateFields) price[k] = Number(values.get(k))
          if (await ctx.setPrice(price)) close(true)
        }}
      >
        <label>
          {t('costs.clientAndModel')}
          <select value={mkey(option)} onChange={(e) => choose(e.target.value)}>
            {options.map((o) => (
              <option key={mkey(o)} value={mkey(o)}>
                {names[o.client]} · {o.model}
              </option>
            ))}
          </select>
        </label>
        <div className="formPart">
          <div className="formPair even" key={mkey(option)}>
            {rateFields.map(([k, label]) => (
              <label key={k}>
                {t(label)}
                <input
                  type="number"
                  required
                  name={k}
                  step="any"
                  min={0}
                  max={1000000}
                  defaultValue={rate?.[k]}
                  placeholder="0.00"
                />
              </label>
            ))}
          </div>
          <small>
            {rate && !custom && t('costs.referencePrice') + ' · '} {t('costs.priceUnit')}
          </small>
        </div>
      </form>
      <p>{t('costs.priceScope')}</p>
      <div className="formEnd">
        {custom && (
          <button
            className="btn ghost"
            onClick={async () => {
              if (await ctx.setPrice(custom, true)) close(true)
            }}
          >
            {t('costs.removePrice')}
          </button>
        )}
        <button form={form} className="btn primary">
          {t('costs.savePrice')}
        </button>
      </div>
    </Modal>
  )
}
