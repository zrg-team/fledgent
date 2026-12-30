import { workflow } from './workflow'

export const walkthrough = workflow({
  id: 'walkthrough',
  group: 'video',
  tools: ['repo-images', 'repo-html'],
  programs: [
    { id: 'node', need: 'must' },
    { id: 'browser', need: 'must' },
    { id: 'ffmpeg', need: 'nice' },
  ],
  task: 'Turn a screen recording into a step-by-step guide with clickable hotspots, masked private details and recovery steps.',
  deliver: [
    'A self-contained guided demo',
    'Annotated steps and recovery tips',
    'A list of fields to hide before sharing',
  ],
  verify:
    'Have someone follow the guide from a clean start. Verify the final state and check every captured field.',
})
