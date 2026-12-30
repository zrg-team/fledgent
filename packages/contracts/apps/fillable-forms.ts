import { workflow } from './workflow'

export const fillableForms = workflow({
  id: 'fillable-forms',
  group: 'documents',
  tools: ['repo-images', 'repo-units'],
  programs: [
    { id: 'uv', need: 'must' },
    { id: 'browser', need: 'nice' },
  ],
  task: 'Convert blank forms into editable PDF fields with labels, checkboxes and a deliberate keyboard order.',
  deliver: ['A fillable PDF copy', 'Named fields and checkboxes', 'A keyboard navigation test'],
  verify: 'Fill with synthetic values, save, reopen and test tab order and long answers.',
})
