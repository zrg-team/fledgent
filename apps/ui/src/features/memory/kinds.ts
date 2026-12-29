import { memoryKinds, type MemoryKind } from '@fledgent/contracts'
import { Box, History, ListChecks, MapPin, UserRound, type LucideIcon } from 'lucide-react'

/** In the order in which they are shown everywhere. */
export const allKinds: readonly MemoryKind[] = [...memoryKinds, 'session']
/** The same sign for a kind everywhere. Its color is in hues.ts. */
export const kindIcons: Record<MemoryKind, LucideIcon> = {
  user: UserRound,
  feedback: ListChecks,
  project: Box,
  reference: MapPin,
  session: History,
}
