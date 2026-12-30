import { seen } from './results'
import type { App } from './types'

/** A workflow ships a local skill with the same name as its catalog entry. */
export function workflow({
  task,
  deliver,
  verify,
  ...app
}: Pick<App, 'id' | 'group' | 'tools' | 'programs'> & {
  task: string
  deliver: string[]
  verify: string
}): App {
  return {
    ...app,
    skills: [{ registry: 'fledgent', id: 'fledgent/' + app.id }],
    brief: `Role: ${task}

How to work
- Read the ${app.id} skill when available. Inspect the project inputs and the programs available before choosing an approach.
- Keep originals intact and make a small working example before processing a batch. Work locally. If an input or program is missing, name it and distinguish a partial result from a completed one.
- Keep editable sources with the output. Leave publishing and changes to external services to the user unless explicitly requested.

Prove that it works
- ${verify}
- Report the checks you ran and what still needs human or device review.

The result
- ${deliver.join('\n- ')}
- ${seen}`,
  }
}
