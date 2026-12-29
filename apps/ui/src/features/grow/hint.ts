import { callsPerTest, ownDraftTests, ownTestLimit } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import type { From } from './useGrow'

/** What the agent does by itself from here, and what that takes from the plan of the user. */
export const growHint = (from: From, t: Translator) =>
  from === 'documents'
    ? t('grow.documentsHint', { count: ownDraftTests, calls: ownDraftTests * callsPerTest })
    : t('grow.sessionsHint', { count: ownTestLimit })
