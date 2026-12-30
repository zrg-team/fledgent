import { workflow } from './workflow'

export const characterRig = workflow({
  id: 'character-rig',
  group: 'models',
  tools: ['repo-images', 'repo-calc'],
  programs: [{ id: 'blender', need: 'must' }],
  task: 'Bind a supplied mesh to a skeleton, map an approved motion clip and return a reusable rig with editable actions.',
  deliver: ['A rigged Blender copy', 'Reusable animation actions', 'Pose checks and a loop preview'],
  verify: 'Review feet, elbows, shoulders and animation loops after reimport.',
})
