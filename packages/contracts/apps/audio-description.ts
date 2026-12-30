import { workflow } from './workflow'

export const audioDescription = workflow({
  id: 'audio-description',
  group: 'video',
  tools: ['repo-calc', 'repo-images'],
  programs: [
    { id: 'ffmpeg', need: 'must' },
    { id: 'python', need: 'nice' },
  ],
  task: 'Use the finished video to identify important silent actions and write timed descriptions and a descriptive transcript.',
  deliver: [
    'Description cues with timecodes',
    'A descriptive transcript',
    'A recording guide with short gaps flagged',
  ],
  verify:
    'Check that descriptions fit natural pauses and convey on-screen information that speech omits.',
})
