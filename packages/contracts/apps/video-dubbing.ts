import { workflow } from './workflow'

export const videoDubbing = workflow({
  id: 'video-dubbing',
  group: 'video',
  tools: ['repo-calc', 'repo-csv', 'repo-time'],
  programs: [
    { id: 'ffmpeg', need: 'must' },
    { id: 'python', need: 'nice' },
  ],
  task: 'Turn a finished video, its cue sheet and approved voices into a second audio track with synced captions and a pronunciation list.',
  deliver: ['An alternate audio track', 'Aligned SRT subtitles', 'A list of lines to record again'],
  verify:
    'Compare cue drift and speech collisions. Flag names for review by a fluent listener. Never infer voice permissions.',
})
