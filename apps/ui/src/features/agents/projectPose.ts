import type { AgentIcon } from '@fledgent/contracts'
import type { BitScene } from '../../app/bitScene'

type Reaction = {
  motion?: AgentIcon['motion']
  face?: AgentIcon['face']
  override?: 'working' | 'waiting'
}

// Keep the character, hat and palette. Each project borrows Bit's gesture for its own scene.
const reactions: Record<BitScene, Reaction> = {
  launch: { motion: 'jump', override: 'working' },
  working: { motion: 'pulse', face: 'focus', override: 'working' },
  thinking: { motion: 'tilt', override: 'working' },
  searching: { motion: 'drift', face: 'focus', override: 'working' },
  learning: { motion: 'float', override: 'working' },
  testing: { motion: 'swing', override: 'working' },
  multitasking: { motion: 'jelly', override: 'working' },
  waiting: { motion: 'tilt', override: 'waiting' },
  done: { motion: 'bounce', face: 'happy' },
  error: { motion: 'shake' },
  sleep: { motion: 'float', face: 'sleepy' },
  wake: { motion: 'jelly', face: 'wink' },
  wave: { motion: 'swing', face: 'happy' },
  lunch: { motion: 'tilt' },
  idle: {},
  evening: { motion: 'float' },
  weekend: { motion: 'dance', face: 'wink' },
  calendar: { motion: 'pulse' },
  party: { motion: 'dance', face: 'sparkle' },
  heart: { motion: 'bounce', face: 'happy' },
}

export const projectScenes = Object.keys(reactions) as BitScene[]

export const isWorkingScene = (scene: BitScene) => reactions[scene].override === 'working'

export const reactsToActivity = (icon: AgentIcon) => icon.motion !== 'none' && icon.adaptive !== false

/** Shared by the editor and the live project. Never write a temporary pose into the saved icon. */
export function projectPose(icon: AgentIcon, scene: BitScene): { icon: AgentIcon; scene?: BitScene } {
  const { override, motion, face } = reactions[scene]
  const chosen = override && icon[override]
  if (chosen) return { icon: { ...icon, motion: chosen } }
  if (!reactsToActivity(icon)) return { icon }
  if (!motion) return { icon, scene }
  const expression = !icon.pixels && !icon.face && face ? { face } : {}
  return { icon: { ...icon, ...expression, motion }, scene }
}
