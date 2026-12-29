/**
 * Colors by lightness, strength and hue (OKLCH). Equal steps look equally large in every hue, so one
 * set of steps gives a usable palette for any color.
 */
export type Color = { l: number; c: number; h: number }

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const gamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
const channels = (hex: string) => [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255))

/** `hex` is a color like #1b1e20. */
export function fromHex(hex: string): Color {
  const [r, g, b] = channels(hex)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(x, y),
    h: Math.atan2(y, x),
  }
}
function toLinear({ l, c, h }: Color) {
  const x = c * Math.cos(h),
    y = c * Math.sin(h)
  const a = (l + 0.3963377774 * x + 0.2158037573 * y) ** 3,
    b = (l - 0.1055613458 * x - 0.0638541728 * y) ** 3,
    d = (l - 0.0894841775 * x - 1.291485548 * y) ** 3
  return [
    4.0767416621 * a - 3.3077115913 * b + 0.2309699292 * d,
    -1.2684380046 * a + 2.6097574011 * b - 0.3413193965 * d,
    -0.0041960863 * a - 0.7034186147 * b + 1.707614701 * d,
  ]
}
/** A color that no screen can show gets weaker until one can. */
export function toHex(color: Color): string {
  const l = Math.min(1, Math.max(0, color.l))
  let c = color.c,
    rgb = toLinear({ ...color, l, c })
  while (c > 0.001 && rgb.some((v) => v < -0.0005 || v > 1.0005)) {
    c *= 0.96
    rgb = toLinear({ ...color, l, c })
  }
  const byte = (v: number) => Math.round(gamma(Math.min(1, Math.max(0, v))) * 255)
  return '#' + rgb.map((v) => byte(v).toString(16).padStart(2, '0')).join('')
}

const light = (hex: string) => {
  const [r, g, b] = channels(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** How well one color can be read on the other, from 1 to 21. Normal text needs 4.5. */
export function contrast(a: string, b: string) {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}
/** Makes a color lighter or darker, only as far as needed to read it on all of these. */
export function readable(color: Color, on: string[], least: number, step: number) {
  let hex = toHex(color)
  for (let l = color.l; l >= 0 && l <= 1 && on.some((x) => contrast(hex, x) < least); l += step)
    hex = toHex({ ...color, l })
  return hex
}
