import { workflow } from './workflow'

export const searchableScans = workflow({
  id: 'searchable-scans',
  group: 'documents',
  tools: ['repo-images'],
  programs: [
    { id: 'tesseract', need: 'must' },
    { id: 'uv', need: 'must' },
  ],
  task: 'Turn scanned PDFs and photographed pages into searchable copies with a text layer and a list of uncertain pages.',
  deliver: ['A searchable PDF copy', 'Text by page', 'Pages and words to verify'],
  verify: 'Preserve page order and count. Confirm that known names and Vietnamese accents can be found.',
})
