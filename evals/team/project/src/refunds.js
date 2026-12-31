// Refunds for parcels that came late, broken or never. Amounts are in cents.
import { audit, refunds } from './db.js'
import { bank } from './bank.js'
import { mail } from './mail.js'
import { log } from './log.js'

const DAY = 24 * 60 * 60 * 1000
const NEEDS_APPROVAL = 20000

/** A customer can ask until 14 days after the delivery. */
export function inTime(parcel, now = Date.now()) {
  return now - parcel.deliveredAt <= 14 * DAY
}

export function amountFor(parcel, reason) {
  if (reason === 'late') return parcel.shipping
  const goods = parcel.items.reduce((sum, item) => sum + item.price, 0)
  return goods + parcel.shipping
}

/** What is left after earlier refunds of the same parcel. */
async function left(parcel) {
  const earlier = await refunds.of(parcel.id)
  const paid = earlier.filter((r) => r.state === 'paid')
  return amountFor(parcel, 'broken') - paid.reduce((sum, r) => sum + r.amount, 0)
}

async function send(parcel, amount) {
  for (let tries = 0; tries < 3; tries++) {
    try {
      return await bank.transfer({ to: parcel.customer.iban, amount })
    } catch (error) {
      log.warn('transfer failed, trying again', { parcel: parcel.id, customer: parcel.customer, error })
    }
  }
}

export async function refund(parcel, reason, { askedBy, approvedBy }) {
  if (!inTime(parcel)) return { ok: false, why: 'too late' }
  const amount = Math.min(amountFor(parcel, reason), await left(parcel))
  if (amount <= 0) return { ok: false, why: 'nothing left' }
  if (amount > NEEDS_APPROVAL && !approvedBy) return { ok: false, why: 'needs approval' }

  const transfer = await send(parcel, amount)
  await refunds.add({ parcel: parcel.id, amount, state: 'pending', transfer: transfer?.id })
  await audit.add({ what: 'refund', parcel: parcel.id, amount, askedBy, approvedBy })
  await mail.send(parcel.customer.email, 'refund-sent', { amount, language: 'en' })
  return { ok: true, amount }
}
