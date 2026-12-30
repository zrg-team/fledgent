import { workflow } from './workflow'

export const barcodeLabels = workflow({
  id: 'barcode-labels',
  group: 'design',
  tools: ['repo-csv', 'repo-units', 'repo-calc'],
  programs: [{ id: 'uv', need: 'must' }],
  task: 'Turn a product export and supplied identifiers into printable label sheets with barcode and shelf text.',
  deliver: ['Print-ready label sheets', 'An ID-to-label index', 'A report of invalid or missing codes'],
  verify: 'Decode each barcode back to its input, flag missing IDs and print one scale test.',
})
