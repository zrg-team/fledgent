import type { Client, Memory } from '@fledgent/contracts'
import { ArrowRight, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { beat } from './calm'
import { lineUp, List, type Only, type Tab } from './List'
import { sumOf, type Answer, type Plan } from './model'
import { fixText, settledBy } from './words'

/** Quick enough that nobody waits, and long enough that people see what the click has done. */
const wave = 520

/**
 * Everything that does not match, as a list. Nobody has to come here: all of it has an answer already. But
 * the user can look at each of them, and change it.
 */
export function Check({
  plan,
  lone,
  clients,
  chosen,
  busy,
  tab: first,
  only,
  open,
  change,
  pick,
  next,
}: {
  plan: Plan
  lone?: Memory[]
  clients: readonly Client[]
  chosen?: string
  busy: boolean
  /** What the user wants to see. */
  tab: Tab
  only: Only
  open: (id: string) => void
  change: (part: Partial<Plan>) => void
  pick: (id: string, answer: Answer) => void
  next: () => void
}) {
  const { t } = useI18n()
  const { from, fixed } = plan,
    { list } = from
  const [tab, go] = useState<Tab>(first),
    [fixing, fix] = useState(false)
  async function order() {
    lineUp()
    fix(true)
    await beat(wave)
    change({ fixed: true })
    fix(false)
  }
  return (
    <div className="obSheet">
      <header>
        <div className="obHead">
          <h1 aria-live="polite">
            {!list.length
              ? t('setup.noMismatches')
              : fixed
                ? t('setup.settled', { count: list.length - sumOf(plan).kept })
                : t('setup.mismatches', { count: list.length })}
          </h1>
          <p>{fixed ? settledBy(t, plan) : t(list.length ? 'setup.listSub' : 'setup.keeps')}</p>
        </div>
        <div className="obActs">
          {fixed || !list.length ? (
            <button className="btn primary obLarge" disabled={busy} onClick={next}>
              {t('setup.next')}
              <ArrowRight />
            </button>
          ) : (
            <button
              className="btn primary obLarge"
              disabled={busy || fixing}
              onClick={() => void order()}
            >
              {fixText(t, plan)}
            </button>
          )}
        </div>
      </header>
      <List
        {...{ plan, lone, clients, chosen, tab, go, open, pick, change }}
        first={only}
        fixing={fixing || !!fixed}
      />
      <p className="obQuiet">
        <Undo2 />
        {t('setup.keeps')}
      </p>
    </div>
  )
}
