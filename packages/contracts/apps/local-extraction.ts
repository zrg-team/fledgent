import { workflow } from './workflow'

export const localExtraction = workflow({
  id: 'local-extraction',
  group: 'software',
  tools: ['repo-csv', 'repo-docx', 'repo-json'],
  programs: [
    { id: 'ollama', need: 'must' },
    { id: 'python', need: 'must' },
  ],
  task: 'Process selected documents with a local model into schema-checked records and a review queue for missing values.',
  deliver: ['A JSON schema', 'Validated records with source excerpts', 'A queue for uncertain fields'],
  verify:
    'Check evidence for every field, then rerun with an absent field and a malformed file. Benchmark on the target hardware.',
})
