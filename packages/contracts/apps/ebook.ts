import { workflow } from './workflow'

export const ebook = workflow({
  id: 'ebook',
  group: 'documents',
  tools: ['repo-docx', 'repo-links', 'repo-images', 'repo-epub'],
  programs: [
    { id: 'pandoc', need: 'must' },
    { id: 'uv', need: 'nice' },
  ],
  task: 'Turn a manuscript into a reflowable EPUB with chapter navigation, metadata, figures and notes.',
  deliver: ['An EPUB with a cover', 'A linked table of contents', 'A validation report'],
  verify: 'Validate the file, follow chapter links and reflow at different font sizes.',
})
