// Pixel artwork and garment anchor points from the Team design.
type Sprite = {
  eye?: number[]
  body: string
  shade: string
  shine: string
  patch?: string
  detail?: string
  tone?: string
  trim?: string
  eyePatch?: boolean
  fresh?: boolean
}
type Fit = {
  cut: number
  over?: number
  belly?: number[]
  feet?: number
  low?: string
  brow?: number
  ears?: number[][]
  rows?: number
}
type Options = {
  wide?: number
  dx?: number
  up?: number
  drop?: number
  fixed?: number | boolean
  front?: number
  glass?: number | boolean
  center?: number
  only?: number
  bridge?: number
  rim?: string
  chain?: boolean | number
  five?: boolean | number
  band?: string
  dark?: number | boolean
  strap?: number | boolean
  under?: string
  down?: number
}
type Accessory = [string, string, Options?]
export const sprites: Record<string, Sprite> = {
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
  mouse: {
    eye: [4, 7],
    trim: '#ff8fa8',
    body: 'M1 1h3v1H1zM12 1h3v1H12zM0 2h5v1H0zM11 2h5v1H11zM0 3h5v1H0zM6 3h4v1H6zM11 3h5v1H11zM0 4h16v1H0zM1 5h14v1H1zM2 6h12v1H2zM2 7h12v1H2zM1 8h14v1H1zM1 9h14v1H1zM1 10h14v1H1zM1 11h14v1H1zM2 12h12v1H2zM3 13h10v1H3zM3 14h3v1H3zM10 14h3v1H10z',
    shade:
      'M14 8h1v1H14zM14 9h1v1H14zM14 10h1v1H14zM1 11h1v1H1zM14 11h1v1H14zM2 12h2v1H2zM12 12h2v1H12zM3 13h10v1H3z',
    shine: 'M1 2h1v1H1zM6 4h3v1H6zM5 5h1v1H5zM2 6h1v1H2zM1 8h1v1H1zM1 9h1v1H1z',
    patch: 'M2 2h2v1H2zM12 2h2v1H12zM1 3h3v1H1zM12 3h3v1H12zM1 4h3v1H1zM12 4h3v1H12z',
    detail: 'M7 10h2v1H7zM7 11h2v1H7z',
    fresh: true,
  },
  koala: {
    eye: [4, 6],
    body: 'M1 1h2v1H1zM13 1h2v1H13zM0 2h5v1H0zM6 2h4v1H6zM11 2h5v1H11zM0 3h16v1H0zM0 4h16v1H0zM0 5h16v1H0zM1 6h14v1H1zM2 7h12v1H2zM2 8h12v1H2zM1 9h14v1H1zM1 10h14v1H1zM1 11h14v1H1zM1 12h14v1H1zM2 13h12v1H2zM3 14h3v1H3zM10 14h3v1H10z',
    shade: 'M14 9h1v1H14zM14 10h1v1H14zM14 11h1v1H14zM1 12h2v1H1zM13 12h2v1H13zM2 13h12v1H2z',
    shine: 'M1 2h1v1H1zM6 2h4v1H6zM5 3h1v1H5zM4 4h1v1H4zM1 9h1v1H1zM1 10h1v1H1z',
    patch:
      'M2 2h1v1H2zM13 2h2v1H13zM1 3h3v1H1zM13 3h3v1H13zM0 4h4v1H0zM13 4h3v1H13zM1 5h3v1H1zM12 5h3v1H12z',
    detail: 'M7 7h2v1H7zM7 8h2v1H7zM7 9h2v1H7zM7 10h2v1H7z',
    fresh: true,
  },
  pig: {
    eye: [3, 6],
    trim: '#8c3f58',
    body: 'M1 1h2v1H1zM13 1h2v1H13zM1 2h3v1H1zM12 2h3v1H12zM1 3h14v1H1zM2 4h12v1H2zM1 5h14v1H1zM1 6h14v1H1zM1 7h14v1H1zM0 8h16v1H0zM0 9h16v1H0zM0 10h16v1H0zM1 11h14v1H1zM1 12h14v1H1zM2 13h12v1H2zM3 14h2v1H3zM11 14h2v1H11z',
    shade:
      'M14 5h1v1H14zM14 6h1v1H14zM14 7h1v1H14zM14 8h2v1H14zM14 9h2v1H14zM14 10h2v1H14zM13 11h2v1H13zM1 12h2v1H1zM13 12h2v1H13zM2 13h12v1H2z',
    shine: 'M6 3h4v1H6zM5 4h1v1H5zM1 5h1v1H1zM1 6h1v1H1z',
    patch:
      'M2 2h1v1H2zM13 2h1v1H13zM2 3h2v1H2zM12 3h2v1H12zM5 9h6v1H5zM5 10h1v1H5zM7 10h2v1H7zM10 10h1v1H10zM5 11h1v1H5zM7 11h2v1H7zM10 11h1v1H10zM5 12h6v1H5z',
    detail: 'M6 10h1v1H6zM9 10h1v1H9zM6 11h1v1H6zM9 11h1v1H9z',
    fresh: true,
  },
  lion: {
    eye: [4, 6],
    tone: '#c4682f',
    body: 'M4 0h2v1H4zM7 0h2v1H7zM10 0h2v1H10zM2 1h12v1H2zM1 2h14v1H1zM1 3h14v1H1zM0 4h16v1H0zM0 5h16v1H0zM1 6h14v1H1zM0 7h16v1H0zM0 8h16v1H0zM1 9h14v1H1zM0 10h16v1H0zM0 11h16v1H0zM1 12h14v1H1zM2 13h12v1H2zM3 14h3v1H3zM10 14h3v1H10z',
    shade: 'M4 2h1v1H4zM11 2h1v1H11zM4 11h1v1H4zM11 11h1v1H11zM5 12h6v1H5z',
    shine: 'M6 3h3v1H6zM5 4h1v1H5z',
    patch:
      'M4 0h2v1H4zM7 0h2v1H7zM10 0h2v1H10zM2 1h12v1H2zM1 2h14v1H1zM1 3h3v1H1zM12 3h3v1H12zM0 4h4v1H0zM12 4h4v1H12zM0 5h3v1H0zM13 5h3v1H13zM1 6h2v1H1zM13 6h2v1H13zM0 7h3v1H0zM13 7h3v1H13zM0 8h3v1H0zM13 8h3v1H13zM1 9h2v1H1zM13 9h2v1H13zM0 10h4v1H0zM12 10h4v1H12zM0 11h5v1H0zM11 11h5v1H11zM1 12h14v1H1zM2 13h12v1H2z',
    detail: 'M7 9h2v1H7zM6 10h1v1H6zM9 10h1v1H9z',
    fresh: true,
  },
  tiger: {
    eye: [4, 7],
    tone: '#3b3f4c',
    body: 'M2 1h2v1H2zM12 1h2v1H12zM1 2h4v1H1zM11 2h4v1H11zM1 3h14v1H1zM2 4h12v1H2zM1 5h14v1H1zM1 6h14v1H1zM1 7h14v1H1zM1 8h14v1H1zM1 9h14v1H1zM1 10h14v1H1zM1 11h14v1H1zM2 12h12v1H2zM3 13h10v1H3zM3 14h2v1H3zM11 14h2v1H11z',
    shade:
      'M13 3h1v1H13zM13 4h1v1H13zM14 5h1v1H14zM14 7h1v1H14zM14 9h1v1H14zM14 11h1v1H14zM2 12h2v1H2zM12 12h2v1H12zM3 13h10v1H3z',
    shine: 'M2 3h1v1H2zM2 4h1v1H2zM1 5h1v1H1zM6 5h1v1H6zM9 5h1v1H9zM1 7h1v1H1zM1 9h1v1H1zM1 11h1v1H1z',
    patch:
      'M6 3h4v1H6zM7 4h2v1H7zM1 6h2v1H1zM13 6h2v1H13zM1 8h2v1H1zM13 8h2v1H13zM1 10h2v1H1zM13 10h2v1H13z',
    detail: 'M7 10h2v1H7zM6 11h1v1H6zM9 11h1v1H9z',
    fresh: true,
  },
  raccoon: {
    eye: [4, 7],
    tone: '#39424f',
    eyePatch: true,
    body: 'M1 1h2v1H1zM13 1h2v1H13zM1 2h4v1H1zM11 2h4v1H11zM1 3h14v1H1zM2 4h12v1H2zM1 5h14v1H1zM1 6h14v1H1zM1 7h14v1H1zM1 8h14v1H1zM1 9h14v1H1zM1 10h14v1H1zM1 11h14v1H1zM2 12h12v1H2zM3 13h10v1H3zM3 14h2v1H3zM11 14h2v1H11z',
    shade:
      'M13 4h1v1H13zM14 5h1v1H14zM14 6h1v1H14zM14 10h1v1H14zM14 11h1v1H14zM2 12h2v1H2zM12 12h2v1H12zM3 13h10v1H3z',
    shine: 'M6 3h4v1H6zM5 4h1v1H5zM1 5h1v1H1zM1 6h1v1H1zM1 10h1v1H1z',
    patch:
      'M2 2h2v1H2zM12 2h2v1H12zM2 3h3v1H2zM11 3h3v1H11zM5 6h2v1H5zM9 6h2v1H9zM2 7h5v1H2zM9 7h5v1H9zM1 8h6v1H1zM9 8h6v1H9zM1 9h5v1H1zM10 9h5v1H10zM3 10h2v1H3zM11 10h2v1H11z',
    detail: 'M7 10h2v1H7zM6 11h1v1H6zM9 11h1v1H9z',
    fresh: true,
  },
  hedgehog: {
    eye: [4, 8],
    tone: '#7a5444',
    body: 'M6 0h1v1H6zM9 0h1v1H9zM3 1h1v1H3zM5 1h6v1H5zM12 1h1v1H12zM3 2h10v1H3zM1 3h14v1H1zM2 4h12v1H2zM0 5h16v1H0zM1 6h14v1H1zM0 7h16v1H0zM1 8h14v1H1zM0 9h16v1H0zM1 10h14v1H1zM0 11h16v1H0zM1 12h14v1H1zM2 13h12v1H2zM3 14h3v1H3zM10 14h3v1H10z',
    shade: 'M6 2h1v1H6zM9 2h1v1H9zM4 3h1v1H4zM11 3h1v1H11zM3 5h1v1H3zM12 5h1v1H12zM2 13h12v1H2z',
    shine: 'M6 6h1v1H6z',
    patch:
      'M6 0h1v1H6zM9 0h1v1H9zM3 1h1v1H3zM5 1h6v1H5zM12 1h1v1H12zM3 2h10v1H3zM1 3h14v1H1zM2 4h12v1H2zM0 5h6v1H0zM10 5h6v1H10zM1 6h4v1H1zM12 6h3v1H12zM0 7h4v1H0zM12 7h4v1H12zM1 8h2v1H1zM13 8h2v1H13zM0 9h2v1H0zM14 9h2v1H14zM1 10h1v1H1zM14 10h1v1H14zM0 11h1v1H0zM15 11h1v1H15z',
    detail: 'M6 11h4v1H6zM7 12h2v1H7z',
    fresh: true,
  },
  monkey: {
    eye: [4, 6],
    body: 'M4 1h8v1H4zM3 2h10v1H3zM2 3h12v1H2zM2 4h12v1H2zM1 5h14v1H1zM0 6h16v1H0zM0 7h16v1H0zM0 8h16v1H0zM1 9h14v1H1zM2 10h12v1H2zM2 11h12v1H2zM2 12h12v1H2zM3 13h10v1H3zM3 14h3v1H3zM10 14h3v1H10z',
    shade: 'M12 2h1v1H12zM2 9h1v1H2zM13 9h1v1H13zM2 12h2v1H2zM12 12h2v1H12zM3 13h10v1H3z',
    shine: 'M4 1h4v1H4zM3 2h1v1H3zM2 3h1v1H2z',
    patch:
      'M4 4h3v1H4zM9 4h3v1H9zM3 5h10v1H3zM1 6h1v1H1zM3 6h10v1H3zM14 6h1v1H14zM1 7h1v1H1zM3 7h10v1H3zM14 7h1v1H14zM1 8h1v1H1zM3 8h10v1H3zM14 8h1v1H14zM4 9h8v1H4zM3 10h3v1H3zM7 10h2v1H7zM10 10h3v1H10zM3 11h4v1H3zM9 11h4v1H9zM4 12h8v1H4z',
    detail: 'M6 10h1v1H6zM9 10h1v1H9zM7 11h2v1H7z',
    fresh: true,
  },
  cow: {
    eye: [4, 5],
    tone: '#ffe3d6',
    body: 'M1 0h1v1H1zM14 0h1v1H14zM1 1h2v1H1zM13 1h2v1H13zM2 2h12v1H2zM0 3h16v1H0zM1 4h14v1H1zM2 5h12v1H2zM2 6h12v1H2zM2 7h12v1H2zM2 8h12v1H2zM2 9h12v1H2zM1 10h14v1H1zM1 11h14v1H1zM1 12h14v1H1zM2 13h12v1H2zM3 14h2v1H3zM11 14h2v1H11z',
    shade: 'M13 3h1v1H13zM12 4h1v1H12zM14 10h1v1H14zM1 12h1v1H1zM14 12h1v1H14zM2 13h12v1H2z',
    shine: 'M6 2h4v1H6zM4 3h1v1H4zM2 5h1v1H2zM2 6h1v1H2zM1 10h1v1H1z',
    patch:
      'M1 0h1v1H1zM14 0h1v1H14zM1 1h2v1H1zM13 1h2v1H13zM2 2h2v1H2zM12 2h2v1H12zM4 9h8v1H4zM3 10h10v1H3zM2 11h3v1H2zM6 11h4v1H6zM11 11h3v1H11zM2 12h12v1H2zM3 13h10v1H3z',
    detail: 'M5 11h1v1H5zM10 11h1v1H10z',
    fresh: true,
  },
  sheep: {
    eye: [4, 7],
    tone: '#fffaf0',
    body: 'M5 0h2v1H5zM8 0h3v1H8zM3 1h10v1H3zM2 2h12v1H2zM1 3h14v1H1zM2 4h12v1H2zM0 5h1v1H0zM2 5h12v1H2zM15 5h1v1H15zM0 6h16v1H0zM1 7h14v1H1zM2 8h12v1H2zM2 9h12v1H2zM2 10h12v1H2zM2 11h12v1H2zM1 12h14v1H1zM2 13h12v1H2zM3 14h10v1H3zM4 15h2v1H4zM10 15h2v1H10z',
    shade: 'M14 6h1v1H14zM3 12h2v1H3zM11 12h2v1H11zM5 14h6v1H5z',
    shine: 'M3 6h1v1H3zM2 7h1v1H2zM2 8h1v1H2z',
    patch:
      'M5 0h2v1H5zM8 0h3v1H8zM3 1h10v1H3zM2 2h12v1H2zM1 3h14v1H1zM2 4h12v1H2zM2 5h2v1H2zM5 5h2v1H5zM8 5h3v1H8zM12 5h2v1H12zM1 12h2v1H1zM13 12h2v1H13zM2 13h12v1H2zM3 14h10v1H3z',
    detail: 'M6 10h1v1H6zM9 10h1v1H9zM7 11h2v1H7zM4 15h2v1H4zM10 15h2v1H10z',
    fresh: true,
  },
  elephant: {
    eye: [4, 5],
    body: 'M6 1h4v1H6zM1 2h2v1H1zM4 2h8v1H4zM13 2h2v1H13zM0 3h16v1H0zM0 4h16v1H0zM0 5h16v1H0zM0 6h16v1H0zM0 7h16v1H0zM0 8h16v1H0zM1 9h14v1H1zM2 10h12v1H2zM3 11h10v1H3zM3 12h10v1H3zM3 13h10v1H3zM3 14h2v1H3zM7 14h2v1H7zM11 14h2v1H11z',
    shade:
      'M11 3h1v1H11zM9 9h1v1H9zM4 10h1v1H4zM9 10h1v1H9zM11 10h1v1H11zM3 11h1v1H3zM9 11h1v1H9zM12 11h1v1H12zM3 12h2v1H3zM9 12h1v1H9zM11 12h2v1H11zM3 13h4v1H3zM9 13h4v1H9z',
    shine:
      'M6 1h3v1H6zM4 2h2v1H4zM4 3h1v1H4zM7 8h2v1H7zM7 9h1v1H7zM7 10h1v1H7zM7 11h1v1H7zM7 12h1v1H7zM7 13h1v1H7z',
    patch:
      'M1 3h2v1H1zM13 3h2v1H13zM1 4h3v1H1zM12 4h3v1H12zM1 5h3v1H1zM12 5h3v1H12zM1 6h3v1H1zM12 6h3v1H12zM1 7h3v1H1zM12 7h3v1H12zM1 8h3v1H1zM12 8h3v1H12zM2 9h2v1H2zM12 9h2v1H12z',
    fresh: true,
  },
  unicorn: {
    eye: [4, 8],
    tone: '#ff9ecf',
    trim: '#ffd057',
    body: 'M7 0h2v1H7zM7 1h2v1H7zM2 2h1v1H2zM6 2h4v1H6zM13 2h1v1H13zM2 3h2v1H2zM5 3h6v1H5zM12 3h2v1H12zM2 4h12v1H2zM2 5h12v1H2zM1 6h14v1H1zM1 7h14v1H1zM1 8h14v1H1zM1 9h14v1H1zM1 10h14v1H1zM1 11h14v1H1zM2 12h12v1H2zM3 13h10v1H3zM3 14h2v1H3zM11 14h2v1H11z',
    shade: 'M5 11h1v1H5zM10 11h1v1H10zM14 11h1v1H14zM2 12h2v1H2zM12 12h1v1H12zM3 13h10v1H3z',
    shine: 'M2 5h1v1H2zM1 6h1v1H1zM1 7h1v1H1zM1 9h1v1H1zM1 10h1v1H1z',
    patch:
      'M5 3h2v1H5zM9 3h2v1H9zM5 4h7v1H5zM4 5h9v1H4zM4 6h3v1H4zM8 6h7v1H8zM11 7h4v1H11zM11 8h4v1H11zM11 9h4v1H11zM12 10h3v1H12zM12 11h2v1H12zM13 12h1v1H13z',
    detail: 'M7 0h2v1H7zM7 1h2v1H7zM6 2h4v1H6zM7 3h2v1H7z',
    fresh: true,
  },
  deer: {
    eye: [4, 7],
    tone: '#a8744b',
    body: 'M1 0h1v1H1zM4 0h1v1H4zM11 0h1v1H11zM14 0h1v1H14zM1 1h2v1H1zM4 1h1v1H4zM11 1h1v1H11zM13 1h2v1H13zM2 2h3v1H2zM11 2h3v1H11zM4 3h8v1H4zM1 4h2v1H1zM5 4h6v1H5zM13 4h2v1H13zM0 5h16v1H0zM1 6h14v1H1zM2 7h12v1H2zM2 8h12v1H2zM2 9h12v1H2zM2 10h12v1H2zM3 11h10v1H3zM3 12h10v1H3zM4 13h8v1H4zM4 14h2v1H4zM10 14h2v1H10z',
    shade: 'M13 5h1v1H13zM14 6h1v1H14zM13 7h1v1H13zM3 12h2v1H3zM11 12h2v1H11zM4 13h8v1H4z',
    shine: 'M7 3h2v1H7zM4 5h1v1H4zM3 6h1v1H3zM2 7h1v1H2z',
    patch:
      'M1 0h1v1H1zM4 0h1v1H4zM11 0h1v1H11zM14 0h1v1H14zM1 1h2v1H1zM4 1h1v1H4zM11 1h1v1H11zM13 1h2v1H13zM2 2h3v1H2zM11 2h3v1H11zM4 3h2v1H4zM10 3h2v1H10z',
    detail: 'M7 10h2v1H7zM7 11h2v1H7z',
    fresh: true,
  },
  duck: {
    eye: [3, 5],
    trim: '#ff9d3c',
    body: 'M7 0h2v1H7zM5 1h5v1H5zM4 2h8v1H4zM3 3h10v1H3zM2 4h12v1H2zM2 5h13v1H2zM2 6h13v1H2zM2 7h13v1H2zM2 8h13v1H2zM2 9h13v1H2zM1 10h14v1H1zM0 11h16v1H0zM0 12h16v1H0zM1 13h14v1H1zM3 14h10v1H3zM4 15h3v1H4zM9 15h3v1H9z',
    shade:
      'M14 5h1v1H14zM14 6h1v1H14zM14 7h1v1H14zM14 8h1v1H14zM14 9h1v1H14zM14 11h2v1H14zM1 12h1v1H1zM14 12h1v1H14zM1 13h14v1H1zM3 14h10v1H3z',
    shine: 'M6 1h1v1H6zM4 2h4v1H4zM3 3h1v1H3zM2 4h1v1H2z',
    detail: 'M5 8h6v1H5zM4 9h8v1H4zM5 10h6v1H5zM4 15h3v1H4zM9 15h3v1H9z',
    fresh: true,
  },
  turtle: {
    eye: [4, 7],
    tone: '#8a6a45',
    body: 'M5 1h6v1H5zM3 2h10v1H3zM2 3h12v1H2zM1 4h14v1H1zM1 5h14v1H1zM0 6h16v1H0zM0 7h16v1H0zM0 8h16v1H0zM0 9h16v1H0zM1 10h14v1H1zM1 11h14v1H1zM2 12h12v1H2zM3 13h10v1H3zM2 14h3v1H2zM11 14h3v1H11z',
    shade:
      'M6 2h1v1H6zM9 2h1v1H9zM4 3h1v1H4zM11 3h1v1H11zM6 4h4v1H6zM2 5h1v1H2zM13 5h1v1H13zM2 7h1v1H2zM13 7h1v1H13zM2 9h1v1H2zM13 9h1v1H13zM2 11h1v1H2zM13 11h1v1H13zM3 12h2v1H3zM11 12h2v1H11zM3 13h10v1H3z',
    shine: 'M6 6h3v1H6zM4 7h1v1H4z',
    patch:
      'M5 1h6v1H5zM3 2h10v1H3zM2 3h12v1H2zM1 4h14v1H1zM1 5h14v1H1zM0 6h4v1H0zM12 6h4v1H12zM0 7h3v1H0zM13 7h3v1H13zM0 8h3v1H0zM13 8h3v1H13zM0 9h3v1H0zM13 9h3v1H13zM1 10h2v1H1zM13 10h2v1H13zM1 11h2v1H1zM13 11h2v1H13zM2 12h1v1H2zM13 12h1v1H13z',
    detail: 'M6 11h4v1H6z',
    fresh: true,
  },
  strawberry: {
    eye: [4, 7],
    tone: '#5fae62',
    trim: '#fff1cf',
    body: 'M7 1h2v1H7zM3 2h2v1H3zM6 2h4v1H6zM11 2h2v1H11zM3 3h10v1H3zM2 4h12v1H2zM1 5h14v1H1zM1 6h14v1H1zM1 7h14v1H1zM1 8h14v1H1zM1 9h14v1H1zM1 10h14v1H1zM1 11h14v1H1zM2 12h12v1H2zM3 13h10v1H3zM4 14h8v1H4zM6 15h4v1H6z',
    shade:
      'M14 5h1v1H14zM14 6h1v1H14zM14 7h1v1H14zM14 8h1v1H14zM14 9h1v1H14zM14 10h1v1H14zM14 11h1v1H14zM2 12h1v1H2zM13 12h1v1H13zM3 13h1v1H3zM12 13h1v1H12zM4 14h8v1H4zM6 15h4v1H6z',
    shine: 'M1 5h1v1H1zM1 6h1v1H1zM1 7h1v1H1zM1 8h1v1H1z',
    patch:
      'M7 1h2v1H7zM3 2h2v1H3zM6 2h4v1H6zM11 2h2v1H11zM3 3h10v1H3zM4 4h3v1H4zM9 4h3v1H9zM5 5h1v1H5zM10 5h1v1H10z',
    detail:
      'M3 8h1v1H3zM12 8h1v1H12zM7 9h2v1H7zM3 11h1v1H3zM6 11h1v1H6zM9 11h1v1H9zM12 11h1v1H12zM6 13h1v1H6zM9 13h1v1H9z',
    fresh: true,
  },
  jellyfish: {
    eye: [4, 6],
    body: 'M5 1h6v1H5zM3 2h10v1H3zM2 3h12v1H2zM1 4h14v1H1zM1 5h14v1H1zM1 6h14v1H1zM1 7h14v1H1zM1 8h14v1H1zM1 9h14v1H1zM0 10h16v1H0zM1 11h2v1H1zM4 11h2v1H4zM7 11h2v1H7zM10 11h2v1H10zM13 11h2v1H13zM1 12h1v1H1zM4 12h2v1H4zM7 12h2v1H7zM10 12h2v1H10zM14 12h1v1H14zM1 13h1v1H1zM5 13h1v1H5zM7 13h1v1H7zM11 13h1v1H11zM14 13h1v1H14zM2 14h1v1H2zM5 14h1v1H5zM7 14h2v1H7zM11 14h1v1H11zM13 14h1v1H13zM5 15h1v1H5zM8 15h1v1H8zM11 15h1v1H11z',
    shade: 'M14 4h1v1H14zM14 5h1v1H14zM14 6h1v1H14zM14 7h1v1H14zM14 8h1v1H14zM14 9h1v1H14z',
    shine: 'M5 1h4v1H5zM3 2h2v1H3zM2 3h1v1H2zM1 4h1v1H1zM1 5h1v1H1z',
    patch: 'M0 10h16v1H0zM1 11h2v1H1zM4 11h2v1H4zM7 11h2v1H7zM10 11h2v1H10zM13 11h2v1H13z',
    detail: 'M7 9h2v1H7z',
    fresh: true,
  },
  fish: {
    eye: [4, 6],
    body: 'M7 0h3v1H7zM6 1h5v1H6zM4 2h8v1H4zM3 3h10v1H3zM2 4h12v1H2zM1 5h14v1H1zM1 6h14v1H1zM0 7h16v1H0zM0 8h16v1H0zM0 9h16v1H0zM0 10h16v1H0zM0 11h1v1H0zM2 11h12v1H2zM15 11h1v1H15zM3 12h10v1H3zM4 13h8v1H4zM5 14h2v1H5zM9 14h2v1H9zM4 15h2v1H4zM10 15h2v1H10z',
    shade:
      'M14 5h1v1H14zM14 6h1v1H14zM14 7h1v1H14zM13 10h1v1H13zM2 11h1v1H2zM13 11h1v1H13zM3 12h2v1H3zM12 12h1v1H12zM4 13h8v1H4z',
    shine: 'M5 2h3v1H5zM3 3h2v1H3zM2 4h1v1H2zM1 5h1v1H1zM1 6h1v1H1z',
    patch:
      'M7 0h3v1H7zM6 1h5v1H6zM10 2h2v1H10zM0 7h1v1H0zM15 7h1v1H15zM0 8h2v1H0zM14 8h2v1H14zM0 9h3v1H0zM13 9h3v1H13zM0 10h2v1H0zM14 10h2v1H14zM0 11h1v1H0zM15 11h1v1H15zM5 14h2v1H5zM9 14h2v1H9zM4 15h2v1H4zM10 15h2v1H10z',
    detail: 'M7 10h2v1H7zM8 11h1v1H8z',
    fresh: true,
  },
  dragon: {
    eye: [4, 7],
    tone: '#ffd98a',
    body: 'M2 0h1v1H2zM6 0h1v1H6zM9 0h1v1H9zM13 0h1v1H13zM2 1h2v1H2zM6 1h4v1H6zM12 1h2v1H12zM2 2h3v1H2zM6 2h4v1H6zM11 2h3v1H11zM3 3h10v1H3zM3 4h10v1H3zM0 5h1v1H0zM2 5h12v1H2zM15 5h1v1H15zM0 6h16v1H0zM0 7h16v1H0zM0 8h16v1H0zM1 9h14v1H1zM2 10h12v1H2zM1 11h14v1H1zM2 12h12v1H2zM3 13h10v1H3zM3 14h10v1H3zM3 15h2v1H3zM11 15h2v1H11z',
    shade:
      'M12 3h1v1H12zM0 5h1v1H0zM15 5h1v1H15zM0 6h2v1H0zM14 6h2v1H14zM0 7h3v1H0zM14 7h2v1H14zM0 8h2v1H0zM14 8h2v1H14zM1 9h1v1H1zM14 9h1v1H14zM14 11h1v1H14zM2 12h1v1H2zM13 12h1v1H13zM3 13h1v1H3zM12 13h1v1H12z',
    shine: 'M5 3h2v1H5zM3 4h1v1H3zM2 5h1v1H2zM2 6h1v1H2zM1 11h1v1H1z',
    patch:
      'M2 0h1v1H2zM6 0h1v1H6zM9 0h1v1H9zM13 0h1v1H13zM2 1h2v1H2zM6 1h4v1H6zM12 1h2v1H12zM2 2h3v1H2zM6 2h4v1H6zM11 2h3v1H11zM7 3h2v1H7zM5 12h6v1H5zM4 13h8v1H4zM5 14h6v1H5z',
    detail: 'M6 10h4v1H6zM4 11h1v1H4zM11 11h1v1H11z',
    fresh: true,
  },
  axolotl: {
    eye: [3, 6],
    tone: '#ff7fa5',
    body: 'M0 2h1v1H0zM5 2h6v1H5zM15 2h1v1H15zM0 3h2v1H0zM3 3h10v1H3zM14 3h2v1H14zM1 4h14v1H1zM0 5h16v1H0zM1 6h14v1H1zM0 7h16v1H0zM1 8h14v1H1zM0 9h16v1H0zM0 10h1v1H0zM2 10h12v1H2zM15 10h1v1H15zM2 11h12v1H2zM3 12h10v1H3zM3 13h10v1H3zM3 14h2v1H3zM11 14h2v1H11z',
    shade: 'M12 3h1v1H12zM2 11h1v1H2zM13 11h1v1H13zM3 12h2v1H3zM11 12h2v1H11zM3 13h10v1H3z',
    shine: 'M5 2h4v1H5zM3 3h1v1H3zM3 4h1v1H3zM2 5h1v1H2zM2 6h1v1H2z',
    patch:
      'M0 2h1v1H0zM15 2h1v1H15zM0 3h2v1H0zM14 3h2v1H14zM1 4h2v1H1zM14 4h1v1H14zM0 5h2v1H0zM14 5h2v1H14zM1 6h1v1H1zM14 6h1v1H14zM0 7h2v1H0zM14 7h2v1H14zM1 8h1v1H1zM14 8h1v1H14zM0 9h2v1H0zM14 9h2v1H14zM0 10h1v1H0zM15 10h1v1H15z',
    detail: 'M6 10h4v1H6z',
    fresh: true,
  },
  alien: {
    eye: [3, 6],
    body: 'M1 0h2v1H1zM13 0h2v1H13zM1 1h2v1H1zM13 1h2v1H13zM3 2h1v1H3zM7 2h2v1H7zM12 2h1v1H12zM4 3h8v1H4zM3 4h10v1H3zM2 5h12v1H2zM1 6h14v1H1zM1 7h14v1H1zM1 8h14v1H1zM2 9h12v1H2zM2 10h12v1H2zM3 11h10v1H3zM4 12h8v1H4zM5 13h6v1H5zM5 14h2v1H5zM9 14h2v1H9z',
    shade:
      'M3 2h1v1H3zM12 2h1v1H12zM4 3h1v1H4zM10 3h2v1H10zM14 6h1v1H14zM14 7h1v1H14zM14 8h1v1H14zM2 10h1v1H2zM13 10h1v1H13zM3 11h1v1H3zM12 11h1v1H12zM4 12h2v1H4zM10 12h2v1H10zM5 13h6v1H5z',
    shine: 'M7 2h2v1H7zM5 3h2v1H5zM3 4h2v1H3zM2 5h1v1H2zM1 6h1v1H1zM1 7h1v1H1z',
    patch: 'M1 0h2v1H1zM13 0h2v1H13zM1 1h2v1H1zM13 1h2v1H13z',
    detail: 'M7 11h2v1H7z',
    fresh: true,
  },
  cactus: {
    eye: [4, 6],
    tone: '#ff80aa',
    body: 'M6 0h4v1H6zM5 1h6v1H5zM4 2h8v1H4zM3 3h10v1H3zM3 4h10v1H3zM3 5h10v1H3zM14 5h2v1H14zM0 6h2v1H0zM3 6h10v1H3zM14 6h2v1H14zM0 7h2v1H0zM3 7h10v1H3zM14 7h2v1H14zM0 8h2v1H0zM3 8h13v1H3zM0 9h15v1H0zM1 10h13v1H1zM3 11h11v1H3zM3 12h11v1H3zM3 13h10v1H3zM3 14h10v1H3z',
    shade:
      'M12 3h1v1H12zM6 4h1v1H6zM9 4h1v1H9zM12 4h1v1H12zM6 5h1v1H6zM9 5h1v1H9zM12 5h1v1H12zM12 6h1v1H12zM12 7h1v1H12zM12 8h2v1H12zM13 9h1v1H13zM1 10h1v1H1zM13 10h1v1H13zM5 11h1v1H5zM10 11h1v1H10zM13 11h1v1H13zM5 12h1v1H5zM10 12h1v1H10zM13 12h1v1H13zM3 13h2v1H3zM11 13h2v1H11zM3 14h10v1H3z',
    shine: 'M4 2h3v1H4zM3 3h1v1H3zM3 4h1v1H3zM3 6h1v1H3zM3 7h1v1H3z',
    patch: 'M6 0h4v1H6zM5 1h2v1H5zM9 1h2v1H9z',
    detail: 'M7 10h2v1H7z',
    fresh: true,
  },
  flame: {
    eye: [4, 8],
    tone: '#ffe08a',
    body: 'M8 0h1v1H8zM7 1h3v1H7zM2 2h1v1H2zM6 2h4v1H6zM2 3h2v1H2zM6 3h5v1H6zM13 3h1v1H13zM2 4h2v1H2zM5 4h6v1H5zM12 4h2v1H12zM2 5h9v1H2zM12 5h2v1H12zM1 6h13v1H1zM1 7h14v1H1zM1 8h14v1H1zM1 9h14v1H1zM1 10h14v1H1zM1 11h14v1H1zM1 12h14v1H1zM2 13h12v1H2zM3 14h10v1H3z',
    shade:
      'M14 9h1v1H14zM14 10h1v1H14zM14 11h1v1H14zM1 12h1v1H1zM13 12h2v1H13zM2 13h2v1H2zM12 13h2v1H12zM3 14h10v1H3z',
    shine: 'M7 1h1v1H7zM6 2h2v1H6zM6 3h1v1H6zM5 4h1v1H5zM3 5h1v1H3zM1 6h2v1H1zM1 7h1v1H1zM1 8h1v1H1z',
    patch: 'M6 8h4v1H6zM4 9h8v1H4zM3 10h10v1H3zM3 11h4v1H3zM9 11h4v1H9zM3 12h10v1H3zM4 13h8v1H4z',
    detail: 'M7 11h2v1H7z',
    fresh: true,
  },
  moon: {
    eye: [3, 7],
    tone: '#ffd057',
    body: 'M5 0h5v1H5zM3 1h6v1H3zM13 1h1v1H13zM2 2h6v1H2zM12 2h3v1H12zM1 3h7v1H1zM13 3h1v1H13zM1 4h7v1H1zM0 5h9v1H0zM14 5h2v1H14zM0 6h16v1H0zM0 7h16v1H0zM0 8h16v1H0zM0 9h16v1H0zM0 10h16v1H0zM0 11h16v1H0zM1 12h14v1H1zM2 13h12v1H2zM3 14h10v1H3zM5 15h6v1H5z',
    shade:
      'M15 6h1v1H15zM15 7h1v1H15zM15 8h1v1H15zM14 9h2v1H14zM14 10h2v1H14zM14 11h2v1H14zM1 12h1v1H1zM14 12h1v1H14zM2 13h2v1H2zM12 13h2v1H12zM3 14h10v1H3zM5 15h6v1H5z',
    shine:
      'M5 0h4v1H5zM3 1h2v1H3zM2 2h2v1H2zM1 3h2v1H1zM1 4h1v1H1zM0 5h2v1H0zM0 6h1v1H0zM0 7h1v1H0zM0 8h1v1H0z',
    patch: 'M13 1h1v1H13zM12 2h3v1H12zM13 3h1v1H13z',
    detail: 'M6 10h1v1H6zM9 10h1v1H9zM7 11h2v1H7z',
    fresh: true,
  },
}
export const FIT: Record<string, Fit> = {
  bot: { cut: 10, feet: 13, brow: 6 },
  crab: {
    cut: 10,
    belly: [2, 12],
    feet: 12,
    ears: [
      [0, 3, 4, 4],
      [12, 3, 4, 4],
    ],
  },
  bunny: {
    cut: 11,
    feet: 14,
    ears: [
      [3, 1, 4, 6],
      [10, 1, 4, 6],
    ],
  },
  cat: {
    cut: 11,
    feet: 13,
    ears: [
      [3, 2, 2, 4],
      [11, 2, 2, 4],
    ],
  },
  fox: {
    cut: 13,
    over: 2,
    belly: [3, 10],
    low: '...SSSSSSSSSS.../...##......##...',
    ears: [
      [1, 1, 4, 5],
      [12, 1, 3, 5],
    ],
  },
  owl: {
    cut: 10,
    belly: [2, 12],
    feet: 13,
    ears: [
      [2, 1, 3, 3],
      [11, 1, 3, 3],
    ],
  },
  ghost: { cut: 11, belly: [2, 12], feet: 13 },
  frog: {
    cut: 10,
    feet: 14,
    brow: 4,
    ears: [
      [3, 2, 3, 2],
      [10, 2, 3, 2],
    ],
  },
  bear: {
    cut: 11,
    ears: [
      [2, 1, 4, 4],
      [10, 1, 4, 4],
    ],
  },
  bat: {
    cut: 11,
    belly: [3, 10],
    ears: [
      [4, 2, 2, 3],
      [10, 2, 2, 3],
    ],
  },
  slime: { cut: 11, brow: 6 },
  sprout: { cut: 11, brow: 6 },
  panda: {
    cut: 11,
    ears: [
      [1, 1, 4, 5],
      [11, 1, 4, 5],
    ],
  },
  penguin: { cut: 10, feet: 14 },
  chick: { cut: 10, feet: 14 },
  dog: {
    cut: 11,
    belly: [2, 12],
    ears: [
      [0, 2, 4, 10],
      [12, 2, 4, 10],
    ],
  },
  dino: { cut: 12, belly: [2, 12] },
  whale: { cut: 12, belly: [2, 12] },
  octopus: { cut: 11, belly: [3, 10], feet: 12, rows: 5 },
  bee: {
    cut: 10,
    belly: [3, 10],
    feet: 14,
    ears: [
      [4, 1, 3, 4],
      [9, 1, 3, 4],
    ],
  },
  mushroom: { cut: 13, belly: [3, 10], low: '....SSSSSSSS....', brow: 2 },
  pumpkin: { cut: 12, belly: [2, 12] },
  star: { cut: 10, belly: [3, 10], feet: 13 },
  cloud: { cut: 11 },
  mouse: {
    cut: 11,
    feet: 14,
    ears: [
      [0, 1, 4, 5],
      [12, 1, 4, 5],
    ],
  },
  koala: {
    cut: 11,
    feet: 14,
    ears: [
      [0, 1, 4, 5],
      [12, 1, 4, 5],
    ],
  },
  pig: {
    cut: 12,
    feet: 14,
    ears: [
      [1, 1, 4, 4],
      [11, 1, 4, 4],
    ],
  },
  lion: { cut: 13, over: 2, belly: [3, 10], low: '...SSSSSSSSSS.../...##......##...' },
  tiger: {
    cut: 11,
    feet: 14,
    ears: [
      [1, 1, 4, 4],
      [11, 1, 4, 4],
    ],
  },
  raccoon: {
    cut: 11,
    feet: 14,
    ears: [
      [1, 1, 4, 4],
      [11, 1, 4, 4],
    ],
  },
  hedgehog: { cut: 12, feet: 14 },
  monkey: { cut: 11, belly: [2, 12], feet: 14 },
  cow: {
    cut: 12,
    over: 1,
    belly: [2, 12],
    feet: 14,
    ears: [
      [1, 0, 3, 3],
      [12, 0, 3, 3],
    ],
  },
  sheep: { cut: 11, belly: [2, 12] },
  elephant: {
    cut: 12,
    over: 2,
    belly: [3, 10],
    feet: 14,
    ears: [
      [0, 2, 4, 3],
      [12, 2, 4, 3],
    ],
  },
  unicorn: {
    cut: 11,
    feet: 14,
    ears: [
      [2, 2, 3, 3],
      [11, 2, 3, 3],
    ],
  },
  deer: {
    cut: 11,
    belly: [3, 10],
    feet: 14,
    ears: [
      [1, 0, 4, 4],
      [11, 0, 4, 4],
    ],
  },
  duck: { cut: 10, feet: 15 },
  turtle: { cut: 11, belly: [2, 12], feet: 14 },
  strawberry: { cut: 11 },
  jellyfish: { cut: 9, feet: 10 },
  fish: { cut: 11, belly: [3, 10], feet: 14 },
  dragon: {
    cut: 11,
    belly: [2, 12],
    feet: 15,
    ears: [
      [2, 0, 3, 3],
      [11, 0, 3, 3],
    ],
  },
  axolotl: { cut: 10, belly: [2, 12], feet: 14 },
  alien: {
    cut: 12,
    over: 1,
    belly: [4, 8],
    low: '....SSSSSSSS..../.....##..##.....',
    ears: [
      [1, 0, 3, 3],
      [12, 0, 3, 3],
    ],
  },
  cactus: { cut: 10, belly: [2, 12] },
  flame: { cut: 11 },
  moon: { cut: 11 },
}
const hat: Record<string, Accessory> = {
  cap: [
    'Cap',
    '....11111111....../...177111111...../..177111111111..../..111111111111..../..3333333333332222',
    { dx: 1 },
  ],
  beanie: [
    'Beanie',
    '.......22......./......2222....../....11111111..../...1131131131.../..113113113111../..222222222222../..262626262626..',
  ],
  hardhat: [
    'Hard hat',
    '......1771....../....11711711..../...1171171111.../..117117111111../..111111111111../.33333333333333.',
  ],
  miner: [
    'Headlamp',
    '......1771....../....11144111..../...111y44y111.../..1111y44y1111../..111144441111../.33333333333333.',
  ],
  chef: [
    'Chef hat',
    '.....44444444.../..444444444444../..44s444s444s4../..44s444s444s4../...4444444444.../...4s44s44s44.../...4444444444.../...ssssssssss...',
  ],
  fedora: [
    'Fedora',
    '....111..111..../...1711111111.../...1711111111.../...1111111111.../...2222222222.../1111111111111111/.33333333333333.',
  ],
  detective: [
    'Detective',
    '.......22......./....13122131..../...1131221311.../..113112211311../..333333333333../.11111111111111./11............11',
    { drop: 1 },
  ],
  wizard: [
    'Wizard',
    '.........111..../........1131..../.......111....../......1711....../.....171y11...../....171yyy11..../....1711y111..../...171111y111.../...2222222222.../1111111111111111/.33333333333333.',
  ],
  crown: [
    'Crown',
    '..y....yy....y../..yy..yyyy..yy../..yyy.yyyy.yyy../..yyyyyyyyyyyy../..y1yy2442yy1y../..oooooooooooo..',
  ],
  tophat: [
    'Top hat',
    '...1111111111.../...1711111111.../...1711111111.../...1711111111.../...1711111111.../...2222222222.../.11111111111111.',
  ],
  graduate: [
    'Graduate',
    '.......11......./....11111111..../.11117711111111./...3111111113.y./...1111111111.y./...3333333333.yy/..............yy',
    { drop: 1 },
  ],
  beret: [
    'Beret',
    '.........1....../...11111111...../..17711111111../.1771111111111./.1111111111111./..333333333333..',
  ],
  cowboy: [
    'Cowboy',
    '....111..111..../...1711111111.../...1711111111.../...2222222222.../1..1111111111..1/1111111111111111/.33333333333333.',
  ],
  party: [
    'Party hat',
    '.......yy......./......yyyy....../.......11......./......1122....../......2211....../.....112211...../.....221122...../....11221122..../....yyyyyyyy....',
  ],
  viking: [
    'Viking',
    '4..............4/44............44/w44...1111...44w/.w44.171111.44w./..w1117yy1111w../...1111yy1111.../..yyyyyyyyyyyy..',
  ],
  pirate: [
    'Pirate',
    '.......11......./....11111111..../..111144441111../.11111k44k11111./1111114444111111/1111111441111111/2222222222222222',
  ],
  captain: [
    'Captain',
    '....44444444..../..444444444444../.44444444444444./..111111111111../..11111yy11111../..kkkkkkkkkkkk../...kkkkkkkkkk...',
    { drop: 1 },
  ],
  straw: [
    'Straw hat',
    '....yyyyyyyy..../...ywyywyywyyy.../...yyyyyyyyyy.../...1111111111.../yyyyyyyyyyyyyyyy/.oooooooooooooo.',
  ],
  santa: [
    'Winter hat',
    '............44../.....11111..44../....1711111111../...171111111..../..17111111111.../..444444444444../..4s44s44s44s4..',
  ],
  propeller: [
    'Propeller',
    '.rrrr.yy.uuuu.../.......ss......./....11221122..../...1112211221.../..111221122112../..333333333333..',
  ],
  headphones: [
    'Headphones',
    '....11111111..../..113333333311../..13........31../.11..........11./111..........111/131..........131/131..........131/111..........111',
    { drop: 4, front: 1 },
  ],
  headset: [
    'Headset',
    '....kkkkkkkk..../..kk........kk../..k..........k../.11..........11./.11..........11./.11..........11./..............k./..........11kk..',
    { drop: 5, front: 1 },
  ],
  bow: ['Bow', '.........11...11/.........1711171/.........1113111/.........1711171/.........11...11'],
  flower: [
    'Flower',
    '...........1.1../..........11111./...........1y1../..........11111./...........1.1..',
  ],
  blossoms: ['Flower crown', '..pp..yy..uu..pp/.p44pyooyu44up44/.p44pyooyu44up44/ggppggyygguuggpp'],
  halo: ['Halo', '....yyyyyyyy..../..yy........yy../....yyyyyyyy..../................/................'],
  ninja: [
    'Headband',
    '..............1./..............11/..11111111111111/..177111111111../..............1.',
  ],
  bandana: [
    'Bandana',
    '....11111111..../...1141111411.../..111111411111../..1141111114111./..1111141111133./...............33',
  ],
  knight: [
    'Knight',
    '......11......../.....1111......./....sss11sss..../...s4sssssssss.../..s4ssssssssss../..ssSSSSSSSSss../..ss........ss../..ss........ss../..Ss........sS../..Ss........sS..',
    { drop: 4, front: 1 },
  ],
  space: [
    'Space helmet',
    '.....444444...../...44mmmmmm44.../..4mmmmmmmmmm4../.4mm44mmmmmmmm4./.4m44mmmmmmmmm4./4mm4mmmmmmmmmmm4/4mmmmmmmmmmmmmm4/4mmmmmmmmmmmmmm4/4mmmmmmmmmmmmmm4/4mmmmmmmmmmmmmm4/4mmmmmmmmmmmm4m4/.4mmmmmmmmmmmm4./.4mmmmmmmmmmmm4./..444444444444..',
    { glass: 1, front: 1, fixed: 15 },
  ],
  bike: [
    'Bike helmet',
    '....11111111..../..113311331111../.11331133113311./.11331133113311./..222222222222..',
  ],
  sombrero: [
    'Sombrero',
    '......1111....../.....112211...../.....122221...../y...11111111...y/yy111111111111yy/.212121212121212./...1111111111...',
    {},
  ],
  bucket: [
    'Bucket hat',
    '....11111111..../...1711111111.../...1711111111.../..222222222222../.11111111111111./.3.1.1.1.1.1.13.',
  ],
  jester: [
    'Jester',
    '.y..........y.../.11..1122..22.../..111112222222../..1111122222222y/y11111122222222./1.yyyyyyyyyyyy2.',
  ],
  sprig: [
    'Sprout',
    '....ggg...ggg.../....gggg.gggg.../.....ggggggg..../........g......./........g.......',
  ],
  antennae: [
    'Antennae',
    '...11......11.../...11......11.../....k......k..../.....k....k...../.....k....k.....',
  ],
  ushanka: [
    'Fur hat',
    '....11111111..../...1111221111.../..111122221111../.wwwwwwwwwwwwww./.wwwwwwwwwwwwww./.ww..........ww./.ww..........ww.',
    { drop: 2, front: 1 },
  ],
  medic: [
    'Medic cap',
    '....44444444..../...4444rr4444.../...44rrrrrr44.../...4444rr4444.../...ssssssssss...',
  ],
  laurel: [
    'Laurel',
    '.g............g./gg.g........g.gg/.ggg........ggg./..gggg....gggg../....gg.gg.gg....',
  ],
  mohawk: [
    'Mohawk',
    '.......1......../......111......./.....11711....../.....11711....../......1711....../......1111......',
  ],
  curls: [
    'Curls',
    '...111.1111.11../..171117111711../.11113111131111./.11.11311131.11./.11..........11./.1............1.',
    { drop: 1 },
  ],
  bun: [
    'Bun',
    '.....1111......./.....1711......./...1111111111.../..111711111111../..113111111311../..11........11..',
    { drop: 1 },
  ],
  aviator: [
    'Aviator',
    '....11111111..../...1711111111.../..11kkk11kkk11../..1kmmmkkmmmk1../..11kkk11kkk11../..33........33../..11........11../..11........11..',
    { drop: 3, front: 1 },
  ],
}
const glasses: Record<string, Accessory> = {
  round: ['Round', '.yy./y..y/y..y/y..y/.yy.', { bridge: 1, rim: 'y' }],
  square: ['Square', 'ssss/s..s/s..s/s..s/ssss', { bridge: 1, rim: 's' }],
  reading: ['Reading', '..../..../2..2/2..2/2222', { bridge: 2 }],
  sun: ['Sunglasses', '..../kkkk/k4kk/kkkk/.kk.', { bridge: 0, dark: 1 }],
  aviators: ['Pilot', 'yyyy/yooy/ywoy/yooy/.yy.', { bridge: 1, dark: 1 }],
  goggles: ['Goggles', '2222/2mm2/2mm2/2mm2/2222', { bridge: 1, strap: 1, glass: 1 }],
  three: ['3D glasses', '4444/4LL4/4LL4/4444/....', { bridge: 1, dark: 1 }],
  heart: ['Hearts', '22.22/22222/22222/.222./..2..', { dark: 1, five: 1 }],
  star: ['Stars', '..y../..y../yyyyy/.yyy./.y.y.', { dark: 1, five: 1 }],
  monocle: ['Monocle', '.yy./y..y/y..y/y..y/.yy.', { only: 1, chain: 1 }],
  patch: ['Eye patch', 'kkkk/kkkk/kkkk/.kk./....', { only: 0, strap: 1, dark: 1 }],
  visor: ['Visor', '', { band: '2222222222222222/2m44mmmmmmmmmmm2/2mmmmmmmmmmmmmm2/2222222222222222' }],
  vr: [
    'VR headset',
    '',
    {
      band: '.kkkkkkkkkkkkkk./kk222222222222kk/kk27222222222kk/kk222222222222kk/.kkkkkk..kkkkkk.',
      wide: 1,
    },
  ],
  mask: [
    'Hero mask',
    '',
    { under: '2222222222222222/2222222222222222/.22222222222222./..2222....2222..' },
  ],
  paint: [
    'War paint',
    '',
    { under: '................/................/..rr........rr../..44........44..', down: 2 },
  ],
}
const face: Record<string, Accessory> = {
  moustache: ['Moustache', '1......1/11111111/.11..11.'],
  whiskers: ['Handlebar', '11....11/.111111.'],
  beard: ['Beard', '11........11/111......111/111111111111/.1111111111./..11111111../...111111...'],
  goatee: ['Goatee', '..11../.1111./.1111./..11..'],
  white: ['Wise beard', '44........44/444444444444/.44s4444s44./..44s44s44../...444444.../....4444....'],
  medical: ['Face mask', 's..........s/.mmmmmmmmmm./.m44444444m./.mmmmmmmmmm.'],
  blush: ['Blush', 'pp........pp/.p........p.'],
  freckles: ['Freckles', 'n.n....n.n/.n......n.'],
  plaster: ['Plaster', '.......ww../......wnnw./.......ww..', { dx: 1 }],
  clown: ['Red nose', 'rr/rr', { up: 1 }],
  gum: ['Bubble gum', '.pp./p44p/p4pp/.pp.'],
  lolly: ['Lollipop', '.....ppp/ssssspwp/.....ppp', { dx: 3 }],
  scarfed: ['Bandit', '111111111111/111411114111/.1111111111./..11111111../....1111....'],
  whisk: ['Whiskers', '4..........4/.44......44./4..........4', { dx: 0 }],
}
const neck: Record<string, Accessory> = {
  tie: ['Tie', '4.22.4/.2222./..22../..22../.2222./..22..'],
  bowtie: ['Bow tie', '22..22/226622/22..22'],
  scarf: ['Scarf', '222222222222/.6262626262./.......22.../.......62.../.......22...'],
  medal: ['Medal', 'r......r/.r....r./..r..r../...yy.../..yyyy../...yy...'],
  badge: ['Badge', 'u......u/u......u/.u....u./..4444../..4kk4../..4444..'],
  stethoscope: ['Stethoscope', 'k......k/k......k/.k....k./..k..k../...k..../...ss...'],
  pearls: ['Pearls', '4.4..4.4/.4.44.4.'],
  kerchief: ['Kerchief', '2222222222/.22222222./..224422../....22....'],
  ruff: ['Ruff', '4s4s4s4s4s4s/.4s4s4s4s4s./..4..44..4..'],
  bell: ['Bell', 'rrrrrrrrrr/....yy..../...yyyy.../....kk....'],
  whistle: ['Whistle', 'k......k/.k....k./..k..k../...22.../..2222..'],
  lei: ['Lei', 'p.y....y.p/.p.yppy.u./..u.yy.p..'],
  amulet: ['Amulet', 'y......y/.y....y./..y22y../...22...'],
  phones: ['Headphones', '22......22/2622222262/22......22'],
}
const outfit: Record<string, [string, string, string, string]> = {
  none: ['Nothing', 'bbbbbbbb', 'bbbb', 'bbbbbbbb'],
  tee: ['T-shirt', '11111111/11122111/11222211/11122111/11111111', '11bb', 'jjjjjjjj'],
  stripes: ['Striped shirt', '11111111/44444444/11111111/44444444/11111111', '4141', 'kkkkkkkk'],
  hoodie: ['Hoodie', '31111113/11411411/11411411/11111111/11333311', '1111', 'jjjjjjjj'],
  suit: ['Suit', '11444411/13444431/11322311/11133111/11143111', '1114', '11111111'],
  lab: ['Lab coat', '4s2222s4/44s22s44/444ss444/4ss4s444/444ss444', '4444', '444ss444'],
  overalls: ['Overalls', '24222242/21222212/2y1111y2/21133112/11133111', '2222', '11111111'],
  apron: ['Apron', '22122122/22111122/21111112/21333312/21311312', '22bb', '21111112'],
  vest: ['Safety vest', '1R1kk1R1/1R1kk1R1/RRRRRRRR/1R1kk1R1/1R1kk1R1', 'kkkk', 'jjjjjjjj'],
  armor: ['Armor', 'ssSssSss/sS1111Ss/ss1yy1ss/sS1111Ss/SSSSSSSS', 'sSss', 'SsSSSSsS'],
  hero: ['Hero', '11222211/12yyyy21/112yy211/11122111/yyyyyyyy', '1111', '11222211'],
  sweater: ['Sweater', '11111111/12121212/21212121/11111111/22222222', '1121', 'nnnnnnnn'],
  raincoat: ['Raincoat', '13111131/11133111/111k3111/11133111/111k3111', '1111', '11133111'],
  space: ['Space suit', '4s4444s4/44kkkk44/44kryk44/44kkkk44/44444444', '4144', '44444444'],
  chef: ['Chef jacket', '44422444/4k4444k4/44444444/4k4444k4/44444444', '4444', 'k4k4k4k4'],
  biker: ['Leather jacket', '31144113/13144131/1131s111/111s3111/1s1s11s1', '1131', 'jjjjjjjj'],
  gi: ['Karate', '444bb444/4444s444/444s4444/11111111/44411s44', '4444', '44444444'],
  kimono: ['Kimono', '112bb211/11122111/11221111/22222222/26222262', '1111', '11111111'],
  dress: ['Dress', '11111111/11111111/22222222/11111111/13111131', '11bb', '13133131'],
  jersey: ['Jersey', '21111112/21444112/21114112/21114112/21114112', '12bb', '22222222'],
  tux: ['Tuxedo', 'kk1441kk/kk4114kk/kkk44kkk/kkkk4kkk/kkkkkkkk', 'kkk4', 'kkkkkkkk'],
  trench: ['Trench coat', '13144131/11344311/1k1331k1/22222y22/1k1331k1', '1131', '11133111'],
  pajamas: ['Pajamas', '14111141/11141111/12111121/11141111/11211211', '1121', '11211211'],
  toga: ['Toga', '44bbbbb4/444bbb44/4444b444/s444444s/4s44444s', 'bbbb', '44444444'],
  poncho: ['Poncho', '11111111/22222222/11111111/21212121/11111111', '1212', '22222222'],
  waistcoat: ['Waistcoat', '11444411/11444411/11144111/111k1111/111k1111', '4444', 'kkkkkkkk'],
  tank: ['Tank top', 'b1bbbb1b/b111111b/11122111/11222211/11111111', 'bbbb', '22222222'],
  officer: ['Officer', '11144111/1y1441y1/1y1111y1/11y11y11/kkkyykkk', 'y111', '11111111'],
  robot: ['Robot', 'ssssssss/skkkkkks/skgkykrs/skkkkkks/ssssssss', 'sSsS', 'SSSSSSSS'],
  turtleneck: ['Turtleneck', '37777773/11111111/11111111/11111111/11111111', '1111', 'kkkkkkkk'],
  scrubs: ['Scrubs', '11bbbb11/111bb111/11111111/11114441/11111111', '11bb', '11111111'],
  bones: ['Bones', 'k444444k/kkk44kkk/k444444k/kkk44kkk/kk4444kk', 'k4kk', 'kkkkkkkk'],
  plaid: ['Plaid shirt', '13131313/22222222/13131313/31313131/22222222', '1323', 'jjjjjjjj'],
  diver: ['Wetsuit', 'kk1111kk/k11kk11k/kkkkkkkk/k1kkkk1k/kk1111kk', 'k1k1', 'kkkkkkkk'],
}
const back: Record<string, [string, string, number]> = {
  cape: [
    'Cape',
    '.....11111111111111...../....1111111111111111..../....1111111111111111..../...111111111111111111.../...113111111111111311.../...113111111111111311.../..11311111111111111311../..11311111111111111311../..11111111111111111111..',
    14,
  ],
  backpack: [
    'Backpack',
    '......111111111111....../....1111111111111111..../...111111111111111111.../...131111111111111131.../...131111111111111131.../...131111111111111131.../...111111111111111111.../...333333333333333333.../....3333333333333333....',
    13,
  ],
  wings: [
    'Angel wings',
    '.44..................44./4444................4444/44444..............44444/4s4444............4444s4/44s444............444s44/.44s44............44s44./.444s4............4s444./..4444............4444../...444............444...',
    11,
  ],
  batwings: [
    'Bat wings',
    '1......................1/11....................11/111..................111/1111................1111/13111..............11131/113111............111311/1.1311............1131.1/...131............131.../....1..............1....',
    10,
  ],
  butterfly: [
    'Butterfly',
    '.111................111./11211..............11211/112211............112211/112221............122211/.11221............12211./..1111............1111../.12211............11221./.12221............12221./..111..............111..',
    11,
  ],
  jetpack: [
    'Jetpack',
    '...ss..............ss.../..s44s............s44s../..s44s............s44s../..s11s............s11s../..s11s............s11s../..ssss............ssss../...yy..............yy.../..yoo..............oyo../...r................r...',
    14,
  ],
  quiver: [
    'Quiver',
    '.................r..g.../................rr.gg.y./.................n..n.yy/.................n..n.n./................NNNNNNN./................NnnnnnN./................NnnnnnN.',
    9,
  ],
  balloons: [
    'Balloons',
    '.rrr..............uuu.../rr4rr............uu4uu../rrrrr............uuuuu../rrrrr............uuuuu../.rrr..............uuu.../..s................s..../..s...............s...../..s................yyy../..s...............yy4yy./...s..............yyyyy./...s..............yyyyy./...s...............yyy../....s...............s.../....s..............s..../.....s............s.....',
    -2,
  ],
  shell: [
    'Shell',
    '......111111111111....../....1131131131131131..../...113113113113113113.../..11311311311311311311../..11311311311311311311../..33333333333333333333../..11311311311311311311../...113113113113113113.../....wwwwwwwwwwwwwwww....',
    13,
  ],
  rocket: [
    'Rockets',
    '....r..............r..../...444............444.../...4u4............4u4.../...444............444.../..r444r..........r444r../..r444r..........r444r../...yoy............yoy.../....o..............o....',
    13,
  ],
  scroll: [
    'Scroll case',
    '...ww.................../..wwww................../...wnn................../....nn................../.....nn................./......n.................',
    11,
  ],
  kite: [
    'Kite',
    '...................11.../..................1122../.................111222./................11112222/................22221111/.................222111./..................2211../...................21.../...................s..../..................p...../...................s..../..................p.....',
    -1,
  ],
}
const right: Record<string, [string, string, number, number, Options?]> = {
  wrench: ['Wrench', 's...s/ss.ss/.sss./..S../..s../..S../..s../..S../..s..', 2, 7],
  hammer: ['Hammer', 'SsssS/s4sss/SsssS/..n../..n../..n../..n../..N../..n..', 2, 7],
  lens: ['Magnifier', '.kkk./kmmmk/k44mk/kmmmk/.kkk./..n../..n../..N../..N..', 2, 7],
  pencil: ['Pencil', '.k./www/yoy/yoy/yoy/yoy/yoy/yoy/sss/ppp', 1, 6],
  brush: ['Brush', '.2./222/272/222/sss/.n./.n./.n./.N.', 1, 6],
  clipboard: ['Clipboard', '..sss../nnkkknn/n44444n/n4gkk4n/n44444n/n4gkk4n/n44444n/nnnnnnn', 1, 5],
  laptop: [
    'Laptop',
    'kkkkkkkkkk/kmmmmmmmmk/km4m44mmmk/km44mm4mmk/kmmmmmmmmk/ssssssssss',
    0,
    0,
    { center: 17 },
  ],
  book: ['Book', '222222/2yyyy2/272222/272222/272222/444444/222222', 1, 4],
  shield: [
    'Shield',
    'ssssssss/s111111s/s117711s/s177771s/s117711s/s111111s/.s1111s./..s11s../...ss...',
    3,
    4,
  ],
  sword: ['Sword', '..4./.s4./.s4./.s4./.s4./.s4./.s4./yyyy/.nn./.yy.', 1, 8],
  wand: ['Wand', '..y../.yyy./yy4yy/.yyy./..y../..N../..N../..N../..N..', 2, 7],
  megaphone: ['Megaphone', '.....11/...1114/.111114/2111114/.111114/...1114/.nn..11/.nn....', 1, 6],
  coffee: ['Coffee', '.s.s../..s.s./444444/411144/4111.4/411144/44444.', 4, 4],
  flask: ['Flask', 'kkkk./.4m../.4m../.mm../22222/24222/22222/.222.', 2, 5],
  broom: ['Broom', '..n../..n../..n../..n../..n../..n../..n../..n../.rrr./yyyyy/yoyoy', 2, 6],
  camera: ['Camera', '..kkk.../kkkkkkrk/kkssskkk/kksmskkk/kkssskkk/kkkkkkkk', 1, 3],
  flag: [
    'Flag',
    'n1111.../n1111111/n1111111/n1111111/n...1111/n......./n......./n......./n......./n......./n.......',
    0,
    8,
  ],
  key: ['Key', '.yyy./yy.yy/y...y/yy.yy/.yyy./..y../..yy./..y../..yy.', 2, 5],
  rod: [
    'Fishing rod',
    '......n./.....n.s/....n..s/...n...s/..n....s/..n....s/.n....uu/.n...4uu/n.....uu/N.......',
    1,
    7,
  ],
  guitar: [
    'Guitar',
    '.kkk./..N../..N../..N../..N../..N../.oNo./oooo./oykyo/.oko./oooo./ooooo/.ooo.',
    2,
    5,
  ],
  plant: ['Plant', '.g..g../gg.gg../.gggg.g/..gggg./...g.../oooooo./.oooo../.oooo..', 2, 5],
  umbrella: [
    'Umbrella',
    '.....k...../...11211.../..1122211../.112222211./11222222211/1.1.1.1.1.1/.....n...../.....n...../.....n...../.....n...../.....n...../.....n...../.....nn....',
    4,
    11,
  ],
  saber: ['Light blade', '.2./272/272/272/272/272/272/sss/.k./.k.', 1, 8],
  trophy: ['Trophy', 'yyyyyyy/y.yyy.y/yyywyyy/..yyy../...y.../..yyy../..NNN..', 3, 4],
  torch: ['Torch', '..r../.ro../.oyo./ooyro/.oyo./.NNN./..n../..n../..n..', 2, 7],
  envelope: ['Letter', '4444444/s44444s/4s444s4/44s4s44/444r444/4444444', 1, 3],
  gear: ['Gear', '..s.s../.sssss./ssS.Sss/.s...s./ssS.Sss/.sssss./..s.s..', 1, 4],
  net: ['Net', '.nnn./n4s4n/ns4sn/.4s4./..4../..n../..n../..n../..n..', 2, 7],
  watch: ['Stopwatch', '..kk../.k44k./k4r44k/k4rr4k/k4444k/.kkkk.', 1, 3],
  lantern: ['Lantern', '..k../.kkk./kywyk/kywyk/kyyyk/.kkk.', 2, 1],
  balloon: ['Balloon', '.222./22422/22222/22222/.222./..s../..s../..s../..s../..s../..s..', 2, 10],
  spatula: ['Spatula', 'sss/sks/sks/sss/.s./.s./.n./.n./.n.', 1, 6],
  palette: ['Paints', '.nnnnn./nrnyngn/nnnnnnn/nunnpnn/nnn..n./.nnnn..', 2, 4],
  phone: ['Phone', 'kkkk/kmmk/km4k/kmmk/kmmk/kkkk', 1, 3],
  ball: ['Ball', '.444./44k44/4kkk4/44k44/.444.', 1, 2],
  cube: ['Cube', '..77777/.777773/1111133/1121133/1222133/1121133/111113.', 1, 4],
  clapper: ['Clapper', 'k4k4k4k/4k4k4k4/kkkkkkk/k44444k/k44444k/kkkkkkk', 1, 4],
  fish: ['Fish', '...uuu../u.uuuuu./uuuuukuu/uu4uuuuu/u.u44uu./...uuu..', 2, 3],
  bone: ['Bone', '4...4/44444/.444./..4../..4../..4../.444./44444/4...4', 2, 5],
  spear: ['Trident', 's.s.s/s.s.s/sssss/..s../..n../..n../..n../..n../..n../..n..', 2, 7],
}
export const PARTS = { hat, glasses, face, neck, outfit, back, right, left: right }
export const FIXED: Record<string, string> = {
  '4': '#ffffff',
  k: '#39424b',
  s: '#cbd5dc',
  S: '#8a98a4',
  y: '#ffd057',
  o: '#ff9b4f',
  r: '#ea5757',
  g: '#5cba6c',
  u: '#5aa5f5',
  v: '#a287ff',
  p: '#ff86b0',
  n: '#a8744b',
  N: '#6e472d',
  w: '#fff1cf',
  m: '#a5f0e6',
  j: '#4d72ab',
  R: '#ecf7c4',
}
export const dyes: string[] = [
  '#e85d5d',
  '#f2894b',
  '#f5b83d',
  '#b9d84e',
  '#4fae6a',
  '#2fa7a0',
  '#5bb7ee',
  '#4b78d8',
  '#6658c9',
  '#a56be0',
  '#ee7fb0',
  '#9a6a45',
  '#e6cfa1',
  '#f4f4ef',
  '#8d99a3',
  '#4d5763',
]
export const EYES: Record<string, number[][]> = {
  classic: [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
    [0, 2],
    [1, 2],
  ],
  happy: [
    [0, 0],
    [1, 0],
    [-1, 1],
    [2, 1],
    [-1, 2],
    [2, 2],
  ],
  sleepy: [
    [-1, 1],
    [2, 1],
    [0, 2],
    [1, 2],
  ],
  focus: [
    [-1, 0],
    [0, 0],
    [0, 1],
    [1, 1],
    [2, 1],
    [0, 2],
    [1, 2],
    [2, 2],
  ],
  angle: [
    [1, 0],
    [2, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
    [-1, 2],
    [0, 2],
    [1, 2],
  ],
  sparkle: [
    [0, -1],
    [1, -1],
    [0, 0],
    [1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
    [2, 1],
    [0, 2],
    [1, 2],
  ],
}
export const expressions: Record<string, string[]> = {
  classic: ['classic', 'classic'],
  happy: ['happy', 'happy'],
  wink: ['classic', 'happy'],
  sleepy: ['sleepy', 'sleepy'],
  focus: ['focus', 'angle'],
  sparkle: ['sparkle', 'sparkle'],
}
