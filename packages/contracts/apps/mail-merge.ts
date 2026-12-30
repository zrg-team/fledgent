import { workflow } from './workflow'

export const mailMerge = workflow({
  id: 'mail-merge',
  group: 'documents',
  tools: ['repo-csv', 'repo-xlsx', 'repo-docx'],
  programs: [{ id: 'uv', need: 'must' }],
  task: 'Generate separate letters, certificates or event passes from a template and recipient rows, with a local preview and exception list.',
  deliver: ['A field mapping', 'One document per valid row', 'A log of skipped entries'],
  verify: 'Check row counts, missing fields and per-recipient isolation. Do not distribute drafts.',
})
