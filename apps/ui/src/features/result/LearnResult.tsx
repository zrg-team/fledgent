import type { View } from '@fledgent/contracts'
import type { Outcome, Page } from '../../app/context'
import { DocumentResult } from './DocumentResult'
import { SessionResult } from './SessionResult'

export type ResultProps = {
  a: View
  outcome: Outcome
  close: () => void
  open: (page: Page) => void
}

/** What learning led to: a draft, or what is missing and how to get it. */
export function LearnResult(props: ResultProps) {
  return props.outcome.from === 'sessions' ? <SessionResult {...props} /> : <DocumentResult {...props} />
}
