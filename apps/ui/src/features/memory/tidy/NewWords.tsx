import type { TidyFact, TidySide } from '@fledgent/contracts'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'

/** So many memories are named at once. */
const few = 5

/** Memories, and the words that a search also finds each of them by. */
export function NewWords({
  notes,
  words,
  open,
}: {
  notes: readonly TidySide[]
  /** One for each of them, in the same order. */
  words: readonly TidyFact[]
  /** Opens a memory. */
  open: (id: string) => void
}) {
  const { t } = useI18n()
  const [all, showAll] = useState(false)
  return (
    <div className="tidyFacts">
      <ul className="tidyWords">
        {(all ? notes : notes.slice(0, few)).map((n, i) => (
          <li key={n.id}>
            <button className="link" onClick={() => open(n.id)}>
              {n.title}
            </button>
            <span>{words[i]?.text}</span>
          </li>
        ))}
      </ul>
      {!all && notes.length > few && (
        <button className="link" onClick={() => showAll(true)}>
          {t('tidy.allFacts', { count: notes.length })}
          <ChevronDown />
        </button>
      )}
    </div>
  )
}
