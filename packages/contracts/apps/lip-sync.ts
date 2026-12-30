import { workflow } from './workflow'

export const lipSync = workflow({
  id: 'lip-sync',
  group: 'sound',
  tools: ['repo-images', 'repo-calc', 'repo-json'],
  programs: [
    { id: 'python', need: 'must' },
    { id: 'ffmpeg', need: 'nice' },
  ],
  task: 'Turn voice takes into timed mouth poses and a preview using the creator’s character artwork.',
  deliver: ['A timed mouth cue file', 'A sprite pose mapping', 'A playback preview'],
  verify:
    'Check mouth closure in silences and manually review fast phrases and language-specific sounds.',
})
