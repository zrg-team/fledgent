import { workflow } from './workflow'

export const soundLibrary = workflow({
  id: 'sound-library',
  group: 'sound',
  tools: ['repo-csv', 'repo-sqlite', 'repo-duplicates'],
  programs: [
    { id: 'ffmpeg', need: 'must' },
    { id: 'python', need: 'must' },
  ],
  task: 'Organize existing samples into a searchable audition page with tags, waveform previews, duration and source credits.',
  deliver: ['A searchable audio index', 'Waveform previews', 'Missing credits and duplicate candidates'],
  verify: 'Compare index count with the input files. Report unreadable samples and missing attribution.',
})
