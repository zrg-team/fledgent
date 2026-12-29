import { z } from 'zod'
import type { Text } from '@fledgent/i18n'

/** Records from earlier versions hold plain text. New ones hold a code the interface translates. */
export const text: z.ZodType<Text> = z.union([
  z.string(),
  z.object({
    code: z.string(),
    params: z.record(z.union([z.string(), z.number()])).optional(),
    text: z.string(),
  }),
])
