import { workflow } from './workflow'

export const documentDiff = workflow({
  id: 'document-diff',
  group: 'documents',
  tools: ['repo-docx', 'repo-images', 'repo-text'],
  programs: [{ id: 'uv', need: 'must' }],
  task: 'Compare two document versions and show changed numbers, missing clauses and moved paragraphs beside their source pages.',
  deliver: ['A side-by-side comparison', 'Changes with page references', 'A list of uncertain matches'],
  verify:
    'Test a moved paragraph and a changed digit on a reformatted page. Mark uncertain scan matches.',
})
