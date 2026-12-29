import { maxTests, type InstalledSkill, type View } from '@fledgent/contracts'
import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { Gain } from '../../components/Gain'
import { Tick } from '../../components/Tick'
import { useI18n } from '../../i18n/I18nProvider'
import { aboutOf, skillLabel } from '../../lib/skills'

/** The skills with or without a test. One click chooses the whole group. */
export function TestGroup({
  a,
  title,
  list,
  open: first,
  chosen,
  set,
}: {
  a: View
  title: string
  list: InstalledSkill[]
  /** Whether it is open at the start. */
  open: boolean
  chosen: Set<string>
  set: (list: InstalledSkill[], on: boolean) => void
}) {
  const { t, fmt } = useI18n()
  const [open, show] = useState(first)
  const id = useId()
  if (!list.length) return null
  const count = list.filter((s) => chosen.has(s.id)).length,
    full = chosen.size >= maxTests
  return (
    <section className="rowList testGroup">
      <header>
        <input
          type="checkbox"
          aria-label={t('skills.testAll', { group: title })}
          checked={count > 0}
          disabled={!count && full}
          ref={(el) => {
            if (el) el.indeterminate = count > 0 && count < list.length
          }}
          onChange={() => {
            // As many as one test can hold count as all of them.
            set(list, count < list.length && !full)
            show(true)
          }}
        />
        <button aria-expanded={open} aria-controls={id} onClick={() => show(!open)}>
          <b>{title}</b>
          <em>{fmt.number(list.length)}</em>
          <ChevronDown />
        </button>
      </header>
      {open && (
        <div id={id}>
          {list.map((s) => (
            <TestRow
              key={s.id}
              a={a}
              s={s}
              on={chosen.has(s.id)}
              full={full}
              flip={(on) => set([s], on)}
            />
          ))}
        </div>
      )}
    </section>
  )
}

/** One skill under the name it has on its page, with the result of its last test. */
export function TestRow({
  a,
  s,
  on = true,
  full = false,
  flip,
}: {
  a: View
  s: InstalledSkill
  on?: boolean
  /** One test can not hold more skills. */
  full?: boolean
  /** Absent when there is nothing to choose. */
  flip?: (on: boolean) => void
}) {
  const { t, fmt } = useI18n()
  const learned = s.scope === 'learned' && a.policy.skills?.find((x) => x.name === s.name)
  const label = learned ? skillLabel(learned, t) : s.name
  const about = s.description !== label && (
    <span className="cut" title={s.description}>
      {aboutOf(s.description, label)}
    </span>
  )
  const percent = (n: number) => Math.round(n * 100) + '%'
  const result = s.test && (
    <>
      {t('grown.change', { before: percent(s.test.without), after: percent(s.test.with) })}
      <small>
        <Gain from={s.test.without} to={s.test.with} /> · {fmt.time(s.test.at)}
      </small>
    </>
  )
  if (flip)
    return (
      <Tick name={label} about={about} on={on} set={flip} disabled={!on && full}>
        {result}
      </Tick>
    )
  return (
    <div className="row tick">
      <span>
        <b>{label}</b>
        {about && <small>{about}</small>}
      </span>
      {result && <em>{result}</em>}
    </div>
  )
}
