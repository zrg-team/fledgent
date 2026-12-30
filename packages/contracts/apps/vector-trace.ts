import { workflow } from './workflow'

export const vectorTrace = workflow({
  id: 'vector-trace',
  group: 'design',
  tools: ['repo-images', 'repo-svg', 'repo-color'],
  programs: [
    { id: 'inkscape', need: 'must' },
    { id: 'browser', need: 'nice' },
  ],
  task: 'Trace supplied scans and line art into editable SVG paths with separate color layers and a source overlay.',
  deliver: ['An editable SVG', 'A source overlay', 'A list of uncertain shapes'],
  verify: 'Compare contours and counters with the original at high zoom and flag uncertain letters.',
})
