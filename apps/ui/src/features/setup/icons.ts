import { Brain, Cable, GraduationCap, ScrollText, type LucideIcon } from 'lucide-react'
import type { Kind } from './model'

export const kindIcon: Record<Kind, LucideIcon> = {
  instructions: ScrollText,
  memory: Brain,
  skills: GraduationCap,
  servers: Cable,
}
