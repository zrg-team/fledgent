import type { WrittenAsk, WrittenFiles } from '@fledgent/contracts'

const restored = new Set<string>()
/** The first project shows what an edit outside looks like, and the others that all is well. */
export function sampleWritten(id: string, act?: WrittenAsk['act']): WrittenFiles {
  if (act === 'restore') restored.add(id)
  const folder = `C:\\Users\\you\\.fledgent\\projects\\${id}\\files`
  if (!id.endsWith('1') || restored.has(id)) return { folder, differences: [] }
  return {
    folder,
    differences: [
      { file: 'rules.md', line: 4, why: 'changed' },
      { file: 'skills/release/SKILL.md', line: 2, why: 'head' },
    ],
  }
}
