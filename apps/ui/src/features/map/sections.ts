import type { View } from '@fledgent/contracts'
import { learnsAlone } from '../../lib/evaluation'

/** The parts of what an agent has grown and was given. Each one can be opened on its own. */
const sections = ['sessions', 'documents', 'commands', 'servers', 'kit', 'apps'] as const
export type SectionId = (typeof sections)[number]
export type Opened = ReadonlySet<SectionId>

export const everything: Opened = new Set(sections)
/** Where nothing has grown yet, the first step has to be in view. Otherwise all is closed. */
export const atFirst = (a: View): Opened =>
  a.policy.skills?.length || learnsAlone(a) ? new Set() : new Set(['sessions', 'documents'])
