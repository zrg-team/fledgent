import type { AgentIcon } from '@fledgent/contracts'
import { type CSSProperties, memo, type ReactNode } from 'react'
import type { BitScene } from '../app/bitScene'
import { contrast } from '../theme/color'
import { AgentSprite } from './AgentSprite'
import { BitProp } from './Bit'
import { PixelSprite } from './PixelSprite'

export { Bit as Brand } from './Bit'

// Keep the original four pairings until the user picks a look for this agent.
const defaults = [
  { shape: 'bot', color: '#96ead1' },
  { shape: 'crab', color: '#bae6d9' },
  { shape: 'bunny', color: '#b2d3cb' },
  { shape: 'cat', color: '#75e3be' },
] as const

export function defaultIcon(n: number): AgentIcon {
  return { ...defaults[n % defaults.length], motion: 'blink', speed: 'normal' }
}

function animation(motion: AgentIcon['motion']) {
  return motion === 'none' || motion === 'blink' ? 'none' : 'agent-' + motion
}

// A subtle outline on similar backgrounds preserves the exact chosen color.
const toneOf = (color: string) => (contrast(color, '#000000') < 4.5 ? 'dark' : 'light')

/**
 * The same figure without any movement, effect or pose, for a list with many of them. It is drawn once,
 * and what its project does never draws it again.
 */
export const StillBot = memo(function StillBot({ icon }: { icon: AgentIcon }) {
  return (
    <span className="avatar" data-tone={toneOf(icon.color)} data-still aria-hidden="true">
      {icon.pixels ? <PixelSprite icon={icon} /> : <AgentSprite {...icon} />}
    </span>
  )
})

export const Bot = memo(function Bot({
  n,
  icon = defaultIcon(n),
  scene,
  working,
  children,
}: {
  n: number
  icon?: AgentIcon
  scene?: BitScene
  working?: boolean
  /** A member can use the project motion and activity props with its own artwork. */
  children?: ReactNode
}) {
  const { color, motion, speed, hover, effect = 'none' } = icon
  const move =
    scene === 'working' ? 'projectType' : scene === 'sleep' ? 'projectBreathe' : animation(motion)
  const eyes = (m: AgentIcon['motion']) =>
    m === 'blink' || (icon.blink && m !== 'none') ? 'agentBlink' : 'none'
  const look = scene === 'learning' ? 'projectRead' : eyes(motion)
  return (
    <span
      className="avatar"
      data-working={working || undefined}
      data-motion={motion}
      data-scene={scene}
      data-speed={speed}
      data-effect={effect}
      data-tone={toneOf(color)}
      style={
        {
          '--icon-delay': -(n % 11) * 0.53 + 's',
          '--icon-motion': move,
          '--icon-hover': hover ? animation(hover) : move,
          '--icon-eyes': look,
          '--icon-hover-eyes': hover ? eyes(hover) : look,
          '--amount': (icon.intensity ?? 100) / 100,
          '--effect-color': icon.accent ?? color,
        } as CSSProperties
      }
      aria-hidden="true"
    >
      {children ?? (icon.pixels ? <PixelSprite icon={icon} /> : <AgentSprite {...icon} />)}
      {scene && scene !== 'idle' && scene !== 'weekend' && scene !== 'wave' && (
        <svg className="bit agentCue" viewBox="-16 -16 128 128" data-scene={scene} aria-hidden="true">
          <BitProp scene={scene} />
        </svg>
      )}
    </span>
  )
})
