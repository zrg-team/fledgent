import { workflow } from './workflow'

export const citationCheck = workflow({
  id: 'citation-check',
  group: 'documents',
  tools: ['repo-docx', 'repo-links', 'repo-text'],
  programs: [{ id: 'python', need: 'must' }],
  task: 'Reconcile manuscript references with an existing library, find orphan citations and deliver a reusable bibliography file.',
  deliver: ['A citation cross-reference', 'A cleaned bibliography', 'Unresolved editions and IDs'],
  verify: 'Verify IDs, distinguish editions and keep uncertain matches for review.',
})
