import type { AgentIcon } from '@fledgent/contracts'
import { Pixels } from '../features/apps/covers/Pixels'

/** Each digit refers to a color on the agent, so the drawing can be recolored at any time. */
export function pixelColors(icon: AgentIcon): Record<string, string> {
  return {
    1: icon.color,
    2: icon.accent ?? '#ffb65c',
    3: icon.eyes ?? '#10201d',
    4: '#ffffff',
  }
}

export function PixelSprite({ icon }: { icon: AgentIcon }) {
  const rows = icon.pixels?.match(/.{16}/g) ?? []
  return (
    <svg className="agentSprite" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <Pixels rows={rows} colors={pixelColors(icon)} x={0} y={0} size={1} />
    </svg>
  )
}
