import { Cable, Eraser, GraduationCap, ListChecks, ScrollText } from 'lucide-react'

/** What a session is asked for most. The texts are `optimize.do_*`, `about_*`, `short_*` and `task_*`. */
export const requests = [
  { id: 'all', Icon: ListChecks },
  { id: 'instructions', Icon: ScrollText },
  { id: 'servers', Icon: Cable },
  { id: 'skills', Icon: GraduationCap },
  { id: 'clean', Icon: Eraser },
] as const
