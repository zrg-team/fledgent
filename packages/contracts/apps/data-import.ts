import { workflow } from './workflow'

export const dataImport = workflow({
  id: 'data-import',
  group: 'software',
  tools: ['repo-csv', 'repo-sqlite', 'repo-calc', 'repo-sql', 'repo-migrations'],
  programs: [{ id: 'uv', need: 'must' }],
  task: 'Turn messy exports into a repeatable database import with explicit column mappings, rejected rows and a rollback plan.',
  deliver: ['A reusable import script', 'A staging database', 'A row count and rejection report'],
  verify: 'Reconcile row counts and totals on a copy. Verify repeat runs do not duplicate records.',
})
