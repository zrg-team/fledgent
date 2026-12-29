/** The colors and letters of a map, as its painter needs them. Those of the dots come with them. */
export type Look = {
  ground: string
  wire: string
  accent: string
  ink: string
  body: string
  font: string
}

/** Half of a glow, in pixels. It is drawn much larger, which nobody sees in something so soft. */
const glowing = 32

/** Light in a color, weaker from the middle to the edge. */
export function glow(color: string) {
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d')!
  canvas.width = canvas.height = 2 * glowing
  const light = ctx.createRadialGradient(glowing, glowing, 0, glowing, glowing, glowing)
  light.addColorStop(0, '#000')
  light.addColorStop(0.35, '#0007')
  light.addColorStop(1, '#0000')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, 2 * glowing, 2 * glowing)
  // Any color that the styles know can be used like this, also one without letters for it.
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 2 * glowing, 2 * glowing)
  return canvas
}

/** Reads the theme. */
export function readLook(room: HTMLElement): Look {
  const probe = document.createElement('i')
  room.append(probe)
  const color = (name: string) => {
    probe.style.color = `var(${name})`
    return getComputedStyle(probe).color
  }
  const look = {
    ground: color('--bg'),
    wire: color('--wire'),
    accent: color('--accent'),
    ink: color('--ink'),
    body: color('--body'),
    font: getComputedStyle(room).fontFamily,
  }
  probe.remove()
  return look
}
