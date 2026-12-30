import { workflow } from './workflow'

export const productPhotos = workflow({
  id: 'product-photos',
  group: 'design',
  tools: ['repo-images', 'repo-color', 'repo-files'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'browser', need: 'nice' },
  ],
  task: 'Export a whole product catalog at multiple aspect ratios with protected labels, consistent padding and filenames keyed by SKU.',
  deliver: [
    'Separate images by SKU and size',
    'A crop review sheet',
    'A list of low-resolution originals',
  ],
  verify: 'Check every SKU, preserve the original files and surface crops that cut off the product.',
})
