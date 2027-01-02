import { projectModes, type FileClash } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'

const fields = ['name', 'mode', 'icon', 'apps', 'documents'] as const

/**
 * A text that both have changed, as people read it. `project.json` has fields, so it also says which one,
 * and its values come as JSON. A field that this version does not know keeps its own name.
 */
export function partIn(file: string, { part }: FileClash['parts'][number], text: string, t: Translator) {
  if (file !== 'project.json') return { text }
  const [first = part] = part.split(' '),
    field = fields.find((x) => x === first)
  let value: unknown = text
  try {
    value = JSON.parse(text)
  } catch {
    // It stays as it is.
  }
  const mode = field === 'mode' && projectModes.find((x) => x === value)
  return {
    label: field ? t(`projectFiles.field_${field}`) : first,
    text: mode ? t(`modes.name_${mode}`) : typeof value === 'string' ? value : text,
  }
}
