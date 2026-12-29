import type { AgentIcon } from '@fledgent/contracts'
import { contrast } from '../theme/color'

type Sprite = {
  body: string
  shade: string
  shine: string
  patch?: string
  /** Default patch color. When absent, lighten the base color instead. */
  tone?: string
  eyePatch?: boolean
  detail?: string
  trim?: string
  /** Top left of one eye. The other is its mirror image. */
  eye?: [number, number]
}

// Keep the silhouettes on a 16 × 16 grid so the faces read even in the project menu.
const sprites: Record<AgentIcon['shape'], Sprite> = {
  bot: {
    body: 'M6 1h4v2H9v1h3v1h2v2h1v5h-2v2h-2v1H9v-2H7v2H5v-1H3v-2H1V7h1V5h2V4h3V3H6z',
    shade: 'M3 11h10v1H3zM13 6h1v1h1v5h-1V8h-1zM5 14h2v1H5zM9 14h2v1H9z',
    shine: 'M7 1h1v1H7zM4 5h5v1H4zM2 7h1v2H2z',
  },
  crab: {
    body: 'M2 3h2v2h2v1h4V5h2V3h2v3h-1v1h2v2h1v3h-2v-1h-1v3h-2v-2H5v2H3v-3H2v1H0V9h1V7h2V6H2z',
    shade: 'M3 11h10v1H3zM0 11h2v1H0zM14 11h2v1h-2zM3 13h2v1H3zM11 13h2v1h-2z',
    shine: 'M2 3h1v2H2zM4 6h3v1H4zM1 8h1v2H1z',
  },
  bunny: {
    body: 'M3 1h3v1h1v2h1v2h1V3h1V1h3v4h-1v1h-1v1h3v2h1v4h-2v1h-2v1H9v-1H7v1H5v-1H3v-1H1V9h1V7h3V6H4V5H3z',
    shade: 'M1 12h2v1H1zM3 13h10v1H3zM13 12h1V9h1v4h-2z',
    shine: 'M4 7h3v1H4zM2 9h1v2H2z',
    patch: 'M4 2h1v2H4zM5 4h1v2H5zM11 2h1v2h-1zM10 4h1v2h-1z',
    detail: 'M7 11h2v1H7z',
    eye: [4, 9],
  },
  cat: {
    body: 'M3 2h2v2h2v1h2V4h2V2h2v4h1v2h1v5h-2v2h-2v-2H5v2H3v-2H1V8h1V6h1z',
    shade: 'M1 12h14v1H1zM14 8h1v4h-1zM3 14h2v1H3zM11 14h2v1h-2z',
    shine: 'M4 6h3v1H4zM2 8h1v2H2z',
    patch: 'M4 4h1v2H4zM11 4h1v2h-1z',
    detail: 'M7 10h2v1H7zM6 11h1v1H6zM9 11h1v1H9z',
  },
  fox: {
    body: 'M1 1h2v1h2v1h1v1h4V3h1V2h2V1h2v6h-1v2h2v2h-2v1h-2v1h-2v1H9v1H7v-1H6v-1H4v-1H2v-1H0V9h2V7H1z',
    shade: 'M2 3h2v1h1v1H4v1H2zM14 3h-2v1h-1v1h1v1h2zM6 13h4v1H6z',
    shine: 'M5 5h4v1H5zM2 1h1v1H2z',
    patch: 'M0 9h3v1h3v1h4v-1h3V9h3v2h-2v1h-2v1H4v-1H2v-1H0z',
    detail: 'M7 11h2v2H7z',
    eye: [4, 7],
  },
  owl: {
    eyePatch: true,
    body: 'M2 1h2v1h2v1h4V2h2V1h2v4h1v6h-1v2h-2v2h-2v-1H6v1H4v-2H2v-2H1V5h1z',
    shade: 'M1 9h1v2H1zM14 9h1v2h-1zM2 11h2v2H2zM12 11h2v2h-2zM6 12h4v1H6z',
    shine: 'M3 3h2v1H3zM6 4h4v1H6z',
    patch: 'M3 5h4v1h2V5h4v1h1v4h-1v1H9v-1H7v1H3v-1H2V6h1z',
    detail: 'M7 9h2v2H7z',
    eye: [4, 6],
  },
  ghost: {
    body: 'M5 1h6v1h2v2h1v4h2v3h-2v4h-3v-2H9v2H7v-2H5v2H2v-4H0V8h2V4h1V2h2z',
    shade: 'M13 4h1v4h-1zM0 10h2v1H0zM14 10h2v1h-2zM2 14h3v1H2zM7 14h2v1H7zM11 14h3v1h-3z',
    shine: 'M5 2h4v1H5zM3 4h1v3H3z',
    detail: 'M7 9h2v2H7z',
    eye: [4, 6],
  },
  frog: {
    body: 'M3 2h3v1h1v2h2V3h1V2h3v1h2v5h1v4h-2v2h-2v1H9v-1H7v1H4v-1H2v-2H0V8h1V3h2z',
    shade: 'M0 11h2v1H0zM14 11h2v1h-2zM2 13h12v1H2z',
    shine: 'M2 4h1v2H2zM6 6h4v1H6z',
    patch: 'M4 10h8v1h2v2H2v-2h2z',
    detail: 'M4 9h1v1H4zM5 10h6v1H5zM11 9h1v1h-1z',
    eye: [3, 4],
  },
  bear: {
    body: 'M2 1h3v1h1v2h4V2h1V1h3v1h1v4h-2v1h1v1h1v4h-1v1h-2v1H4v-1H2v-1H1V8h1V7h1V6H1V2h1z',
    shade: 'M2 3h2v2H2zM12 3h2v2h-2zM2 12h2v1H2zM4 13h8v1H4zM12 12h2v1h-2z',
    shine: 'M5 5h4v1H5zM2 8h1v2H2z',
    patch: 'M6 9h4v1h1v3H5v-3h1z',
    detail: 'M7 10h2v2H7z',
    eye: [4, 7],
  },
  bat: {
    body: 'M4 2h2v2h1v1h2V4h1V2h2v5h1V6h1V5h2v7h-2v-1h-2v2h-2v1H6v-1H4v-2H2v1H0V5h2v1h1v1h1z',
    shade: 'M1 7h1v1h1v1h1v2H2v-1H1zM15 7h-1v1h-1v1h-1v2h2v-1h1zM6 13h4v1H6z',
    shine: 'M4 2h1v2H4zM6 6h3v1H6zM6 11h1v2H6zM9 11h1v2H9z',
    eye: [5, 8],
  },
  slime: {
    body: 'M7 2h2v2h2v1h1v1h1v2h1v2h1v3h-1v1h-2v1H4v-1H2v-1H1v-3h1V8h1V6h1V5h1V4h2z',
    shade: 'M2 13h10v-1h2v-2h1v3h-1v1h-2v1H4v-1H2z',
    shine: 'M5 5h2v1H5zM3 7h2v1H3zM2 10h1v2H2z',
    detail: 'M7 11h2v1H7z',
    eye: [4, 9],
  },
  sprout: {
    body: 'M1 1h5v1h1v1h1v1h1V3h2V2h4v3h-1v1h-4v1h2v1h2v1h1v4h-2v1h-2v1H5v-1H3v-1H1V9h1V8h2V7h3V6H5V5H2V4H1z',
    shade: 'M4 3h2v1h1v1H5V4H4zM8 5h3v1H9v1H7V6h1zM3 13h10v1h-2v1H5v-1H3z',
    shine: 'M2 2h2v1H2zM4 8h3v1H4zM2 9h1v2H2z',
    eye: [4, 9],
  },
  panda: {
    eyePatch: true,
    body: 'M2 1h3v1h1v1h4V2h1V1h3v1h1v4h-1v1h1v5h-1v1h-2v1H4v-1H2v-1H1V7h1V6H1V2h1z',
    shade: 'M2 12h2v1H2zM4 13h8v1H4zM12 12h2v1h-2z',
    shine: 'M6 4h3v1H6z',
    patch:
      'M2 1h3v1h1v1H4v1H3v2H1V2h1zM14 1h-3v1h-1v1h2v1h1v2h2V2h-1zM4 6h3v4H6v1H3V7h1zM12 6H9v4h1v1h3V7h-1z',
    tone: '#364456',
    detail: 'M7 11h2v1H7z',
    eye: [4, 7],
  },
  penguin: {
    eyePatch: true,
    body: 'M6 1h4v1h2v1h1v2h1v4h1v1h1v3h-2v-1h-1v2h-1v1H9v-1H7v1H4v-1H3v-2H2v1H0v-3h1V9h1V5h1V3h1V2h2z',
    shade: 'M0 12h2v1H0zM14 12h2v1h-2zM4 14h3v1H4zM9 14h3v1H9z',
    shine: 'M5 2h3v1H5z',
    patch: 'M4 5h3v1h2V5h3v1h1v6h-1v1H4v-1H3V6h1z',
    tone: '#fff8e9',
    detail: 'M6 9h4v1H9v1H7v-1H6zM4 14h3v1H4zM9 14h3v1H9z',
    trim: '#ffad43',
    eye: [4, 6],
  },
  chick: {
    body: 'M6 1h2v1h2v1h2v1h1v1h1v4h2v2h-1v1h-2v1h-2v2H9v-1H7v1H5v-2H3v-1H1v-1H0V9h2V5h1V4h1V3h3V2H6z',
    shade: 'M1 11h2v1H1zM13 11h2v1h-2zM5 13h6v1H5z',
    shine: 'M5 4h3v1H5zM3 5h1v2H3z',
    patch: 'M3 9h2v1H3zM11 9h2v1h-2z',
    tone: '#ff9b94',
    detail: 'M6 8h4v2H6zM7 10h2v1H7zM5 14h2v1H5zM9 14h2v1H9z',
    trim: '#eb782d',
    eye: [4, 6],
  },
  dog: {
    body: 'M2 2h3v1h6V2h3v1h1v2h1v6h-1v1h-2v1h-2v1H5v-1H3v-1H1v-1H0V5h1V3h1z',
    shade: 'M3 12h2v1H3zM11 12h2v1h-2zM5 13h6v1H5z',
    shine: 'M6 4h3v1H6z',
    patch: 'M2 2h3v2H4v2H3v5H2v1H1v-1H0V5h1V3h1zM14 2h-3v2h1v2h1v5h1v1h1v-1h1V5h-1V3h-1z',
    tone: '#85513f',
    detail: 'M6 9h4v1H9v2H7v-2H6z',
    eye: [4, 6],
  },
  dino: {
    body: 'M7 1h2v2h2V2h2v3h1v2h1v3h1v3h-2v1h-2v1H4v-1H2v-1H0v-3h1V7h1V5h1V2h2v1h2z',
    shade: 'M0 12h2v1H0zM2 13h2v1H2zM4 14h8v1H4zM12 13h2v1h-2zM14 12h2v1h-2z',
    shine: 'M4 4h3v1H4zM2 7h1v1H2zM3 13h1v1H3zM12 13h1v1h-1z',
    patch: 'M3 2h2v2H3zM7 1h2v2H7zM11 2h2v2h-2zM3 9h10v1h2v2H1v-2h2z',
    detail: 'M5 10h1v1H5zM10 10h1v1h-1zM3 12h10v1H3z',
    eye: [4, 6],
  },
  whale: {
    body: 'M4 1h2v1h1v1h2V2h1V1h2v2h-2v1H9v1h2v1h1v1h1v3h1V8h2v5h-2v1h-3v1H4v-1H2v-1H1v-2H0V8h1V7h1V6h3V5h2V4H6V3H4z',
    shade: 'M4 14h7v1H4zM14 12h2v1h-2z',
    shine: 'M3 6h3v1H3zM1 8h1v2H1z',
    patch: 'M4 1h2v1h1v1h2V2h1V1h2v2h-2v1H9v1H7V4H6V3H4zM2 12h9v1h2v1H2z',
    detail: 'M6 11h1v1H6zM7 12h2v1H7zM9 11h1v1H9z',
    eye: [4, 8],
  },
  octopus: {
    body: 'M5 1h6v1h2v2h1v6h-1v2h2v-1h1v3h-1v1h-3v-2h-1v2H9v-2H7v2H5v-2H4v2H1v-1H0v-3h1v1h2v-2H2V4h1V2h2z',
    shade: 'M1 14h3v1H1zM5 14h2v1H5zM9 14h2v1H9zM12 14h3v1h-3zM13 5h1v5h-1z',
    shine: 'M5 2h4v1H5zM3 4h1v2H3z',
    patch: 'M3 9h2v1H3zM11 9h2v1h-2z',
    detail: 'M6 9h4v3H6zM7 10v1h2v-1z',
    eye: [4, 6],
  },
  bee: {
    body: 'M4 1h2v2h1v1h2V3h1V1h2v2h-1v2h2v1h2v1h1v4h-1v1h-2v-1h-1v2h-1v1H9v1H7v-1H5v-1H4v-2H3v1H1v-1H0V7h1V6h2V5h2V3H4z',
    shade: 'M1 11h2v1H1zM13 11h2v1h-2z',
    shine: 'M5 5h3v1H5zM4 1h1v1H4zM10 1h1v1h-1z',
    patch: 'M0 7h1V6h2v5H0zM13 6h2v1h1v4h-3z',
    tone: '#bcf4ff',
    detail: 'M4 11h8v1H4zM5 13h6v1H5z',
    trim: '#674639',
    eye: [4, 7],
  },
  mushroom: {
    eyePatch: true,
    body: 'M5 1h6v1h2v1h1v2h1v2h1v2h-1v1h-2v3h-1v1h-2v1H6v-1H4v-1H3v-3H1V9H0V7h1V5h1V3h1V2h2z',
    shade: 'M0 8h16v1H0zM1 9h2v1H1zM13 9h2v1h-2z',
    shine: 'M4 3h2v1H4z',
    patch: 'M6 2h4v3H6zM2 5h2v3H2zM12 5h2v3h-2zM3 9h10v4h-1v1h-2v1H6v-1H4v-1H3z',
    tone: '#ffeecf',
    detail: 'M7 13h2v1H7z',
    trim: '#ad655b',
    eye: [5, 10],
  },
  pumpkin: {
    body: 'M7 1h3v1H9v1h3v1h1v1h2v2h1v6h-2v1h-3v1H5v-1H2v-1H0V7h1V5h2V4h4z',
    shade: 'M1 7h1v5H1zM14 7h1v5h-1zM3 5h1v2H3zM12 5h1v2h-1zM5 14h6v1H5z',
    shine: 'M6 5h3v1H6zM2 7h1v2H2z',
    patch: 'M7 1h3v1H9v2H7zM4 4h3v1H4zM9 3h3v2H9z',
    tone: '#64b56b',
    detail: 'M4 10h2v1h1v-1h2v1h1v-1h2v2h-2v1H6v-1H4z',
    eye: [4, 7],
  },
  star: {
    body: 'M7 0h2v2h1v2h1v1h5v2h-1v1h-1v1h-1v1h-1v2h1v3h-2v-1H9v-1H7v1H5v1H3v-3h1v-2H3V9H2V8H1V7H0V5h5V4h1V2h1z',
    shade: 'M2 8h1v1H2zM3 9h1v1H3zM12 9h1v1h-1zM13 8h1v1h-1zM3 14h2v1H3zM11 14h2v1h-2z',
    shine: 'M7 2h1v2H7zM2 6h3v1H2z',
    patch: 'M4 10h2v1H4zM10 10h2v1h-2z',
    detail: 'M7 10h2v1H7z',
    eye: [5, 7],
  },
  cloud: {
    body: 'M6 2h4v1h2v2h2v2h1v1h1v4h-1v1h-3v1H4v-1H1v-1H0V8h1V7h1V5h2V3h2z',
    shade: 'M1 12h3v1H1zM4 13h8v1H4zM12 12h3v1h-3zM15 9h1v3h-1z',
    shine: 'M6 3h3v1H6zM3 6h2v1H3zM1 8h1v2H1z',
    patch: 'M2 10h2v1H2zM12 10h2v1h-2z',
    detail: 'M6 10h1v1H6zM7 11h2v1H7zM9 10h1v1H9z',
    eye: [4, 7],
  },
}

type Outfit = Pick<AgentIcon, 'shape' | 'color' | 'face' | 'hat' | 'accent' | 'eyes'>
type Hat = {
  color: string
  body: string
  shade: string
  shine: string
  /** Height above the forehead. The other accessories sit directly over the sprite. */
  brim?: number
}

const hats: Record<Exclude<AgentIcon['hat'], undefined | 'none'>, Hat> = {
  crown: {
    color: '#ffce53',
    body: 'M3 1h2v1h2V0h2v2h2V1h2v3h-1v2H4V4H3z',
    shade: 'M4 5h8v1H4zM7 3h2v1H7z',
    shine: 'M3 1h1v1H3zM7 0h1v1H7zM11 1h1v1h-1zM5 3h1v1H5z',
    brim: 6,
  },
  headphones: {
    color: '#b093ff',
    body: 'M4 1h8v1h2v2h1v3h1v5h-3V6h1V4h-2V3H4v1H2v2h1v6H0V7h1V4h1V2h2z',
    shade: 'M0 10h3v2H0zM13 10h3v2h-3zM4 2h8v1H4z',
    shine: 'M1 7h1v2H1zM14 7h1v2h-1zM4 1h4v1H4z',
  },
  bow: {
    color: '#ff76a6',
    body: 'M1 1h2v1h4V1h2v5H7V5H3v1H1z',
    shade: 'M3 3h1v2H3zM6 3h1v2H6zM1 5h2v1H1zM7 5h2v1H7z',
    shine: 'M1 1h1v2H1zM4 2h1v1H4zM7 1h1v1H7z',
  },
  wizard: {
    color: '#a185ff',
    body: 'M9 0h4v1h-2v2h1v2h1v1h2v2H1V6h2V5h1V3h1V2h2V1h2z',
    shade: 'M3 5h10v1H3zM11 3h1v2h-1zM1 7h14v1H1z',
    shine: 'M7 2h1v1h1v1H8v1H7V4H6V3h1zM9 0h2v1H9zM2 6h3v1H2z',
    brim: 8,
  },
  halo: {
    color: '#ffe277',
    body: 'M4 0h8v1h2v2h-2v1H4V3H2V1h2zM5 1v1h6V1z',
    shade: 'M4 3h8v1H4z',
    shine: 'M4 0h4v1H4zM2 1h1v1H2zM11 2h1v1h-1z',
  },
  flower: {
    color: '#ff80aa',
    body: 'M11 0h2v2h2v2h-2v2h-2V4H9V2h2z',
    shade: 'M11 2h2v2h-2zM11 5h2v1h-2zM14 3h1v1h-1z',
    shine: 'M11 0h1v1h-1zM9 2h1v1H9zM11 2h1v1h-1z',
  },
  cap: {
    color: '#60acff',
    body: 'M7 0h2v1h3v1h1v1h1v3H2V3h1V2h1V1h3zM14 5h2v1h-2z',
    shade: 'M7 5h9v1H7zM10 1h1v1h-1zM11 2h1v3h-1z',
    shine: 'M5 2h2v2H5zM3 3h1v1H3z',
    brim: 6,
  },
}

const dark = '#10201d'
const light = '#ffffff'
const inkOn = (color: string) => (contrast(color, dark) >= 3 ? dark : light)

// Each path starts at the top left of an open eye. Both eyes blink as a single group.
const open = 'h2v3h-2z'
const happy = 'm-1 1h1V0h2v1h1v2H2V1H0v2h-1z'
const sleepy = 'm-1 1h1v1h2V1h1v1H2v1H0V2h-1z'
const sparkle = 'm0 -1h2v2h1v1H2v1H0V2h-1V1h1z'
const expressions = {
  classic: [open, open],
  happy: [happy, happy],
  wink: [open, happy],
  sleepy: [sleepy, sleepy],
  focus: ['m-1 0h2v1h2v2H0V1h-1z', 'm1 0h2v1H2v2h-3V1h2z'],
  sparkle: [sparkle, sparkle],
}

export function AgentSprite({
  shape,
  color,
  face = 'classic',
  hat = 'none',
  accent,
  eyes,
}: Outfit) {
  const { body, shade, shine, patch, tone, eyePatch, detail, trim, eye = [4, 8] } = sprites[shape]
  // Make space between the wider expressions on narrow faces.
  const [left, y] = eye
  const x = face === 'classic' ? left : Math.min(4, left)
  const ink = inkOn(color)
  const marking = accent ?? tone ?? (contrast(color, light) < 1.2 ? dark : light)
  const visor = shape === 'bot'
  const visorColor = eyes ? inkOn(eyes) : ink
  const underEyes = visor ? visorColor : eyePatch && (tone || accent) ? marking : color
  const iris = eyes ?? (visor ? light : inkOn(underEyes))
  const glint = inkOn(iris)
  const outline = eyes && contrast(eyes, underEyes) < 2 ? glint : undefined
  const accessory = hat === 'none' ? undefined : hats[hat]
  // Give tall hats room without covering eyes or cropping the tips of ears.
  const lift =
    hat === 'halo'
      ? 5
      : hat === 'bow' || hat === 'flower'
        ? Math.max(0, 6 - y)
        : Math.max(0, (accessory?.brim ?? 0) - Math.min(y - 1, shape === 'whale' ? 5 : 4))
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true" className="agentSprite">
      <g
        transform={
          lift ? `translate(${(8 * lift) / (16 + lift)} 0) scale(${16 / (16 + lift)})` : undefined
        }
      >
        <g transform={lift ? `translate(0 ${lift})` : undefined}>
          <path fill={color} d={body} />
          <path
            fill={patch ? ink : (accent ?? ink)}
            opacity={!patch && accent ? 1 : 0.32}
            d={shade}
          />
          {patch && (
            <path
              fill={marking}
              opacity={tone || accent ? 1 : marking === ink ? 0.2 : 0.55}
              d={patch}
            />
          )}
          <path fill={light} opacity=".7" d={shine} />
          {detail && <path fill={trim ?? ink} d={detail} />}
          {visor && (
            <path
              fill={visorColor}
              opacity={eyes || ink === dark ? 1 : 0.2}
              d="M4 7h8v1h1v3H3V8h1z"
            />
          )}
          <g className="spriteEyes" fill={iris}>
            {expressions[face].map((path, i) => (
              <g key={i} transform={`translate(${i ? 14 - x : x} ${y})`}>
                <path
                  d={visor && path === open ? `M${i ? 0 : 1} 0h1v2h-1z` : 'M0 0' + path}
                  stroke={outline}
                  strokeWidth=".8"
                  paintOrder="stroke"
                />
                {!visor && path === open && <path fill={glint} d="M0 0h1v1H0z" />}
              </g>
            ))}
          </g>
        </g>
        {accessory && (
          <g>
            <path fill={accent ?? accessory.color} d={accessory.body} />
            <path fill={inkOn(accent ?? accessory.color)} opacity=".36" d={accessory.shade} />
            <path fill={light} opacity=".8" d={accessory.shine} />
          </g>
        )}
      </g>
    </svg>
  )
}
