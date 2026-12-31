import type { TeamMember } from '@fledgent/contracts'
import { Check, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { EditText } from '../../components/EditText'
import { useI18n } from '../../i18n/I18nProvider'
import { useStill } from '../../lib/afterClick'
import type { SectionProps } from './Part'

export const mostRules = 5

/** Another rule in the place of this one, or none. A second edit can arrive before the first is saved. */
const swap = (rule: string, next?: string) => (m: TeamMember) => {
  const at = m.always.indexOf(rule)
  return at < 0 ? {} : { always: m.always.toSpliced(at, 1, ...(next ? [next] : [])) }
}

/** What a member is there for, as text, and the few rules that count in every task. */
export function Instructions({ m, update }: Omit<SectionProps, 'ctx'>) {
  const { t } = useI18n()
  const { base } = m
  const always = useStill(m.always)
  // The place for a new rule goes away as soon as the rule is in the list, unless another one follows.
  const [adding, add] = useState<{ after: number; more?: boolean }>()
  const room = always.length < mostRules
  const writing = room && !!adding && (adding.more || adding.after === always.length)
  const changed =
    base && (base.prompt !== m.prompt || JSON.stringify(base.always) !== JSON.stringify(m.always))
  const label = (i: number) => t('team.rule') + ' ' + (i + 1)
  return (
    <section className="memberText">
      <div className="between">
        <h3>{t('team.prompt')}</h3>
        {changed && (
          <button
            type="button"
            className="link"
            onClick={() => void update({ prompt: base.prompt, always: base.always })}
          >
            {t('team.reset')}
          </button>
        )}
      </div>
      <EditText
        name="memberPrompt"
        value={m.prompt}
        label={t('team.prompt')}
        placeholder={t('team.promptHint', { name: m.name })}
        styled
        lines
        most={9}
        max={4000}
        save={(prompt) => update({ prompt })}
      />
      {(writing || !!always.length) && (
        <>
          <h4>{t('team.rules')}</h4>
          <ul className="memberRules">
            {always.map((rule, i) => (
              <li key={i}>
                <Check />
                <EditText
                  value={rule}
                  label={label(i)}
                  styled
                  max={160}
                  save={(text) => update(swap(rule, text))}
                  left={(how, text) => how === 'enter' && text && add({ after: always.length })}
                />
                <button
                  type="button"
                  className="iconBtn small"
                  aria-label={t('common.remove') + ' ' + label(i)}
                  data-tip={t('common.remove')}
                  onClick={() => void update(swap(rule))}
                >
                  <X />
                </button>
              </li>
            ))}
            {writing && (
              <li key={'new' + always.length}>
                <Check />
                <EditText
                  value=""
                  label={label(always.length)}
                  placeholder={t('team.rule')}
                  styled
                  max={160}
                  focus
                  save={(text, how) => {
                    add({ after: always.length, more: how === 'enter' })
                    return update((now) => ({ always: [...now.always, text] }))
                  }}
                  left={(how, text) => (how !== 'enter' || !text) && add(undefined)}
                />
              </li>
            )}
          </ul>
        </>
      )}
      {room ? (
        !writing && (
          <button type="button" className="kitAdd" onClick={() => add({ after: always.length })}>
            <Plus />
            {t('team.addRule')}
          </button>
        )
      ) : (
        <small>{t('team.rulesFull')}</small>
      )}
    </section>
  )
}
