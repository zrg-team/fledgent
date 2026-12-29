/*
 * Fonts for pages: finds the ones of this computer that have every letter of a text, and brings
 * free ones from the official repository of Google Fonts.
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fail } from './browser.mjs'

// One fixed state of https://github.com/google/fonts. Each file is compared with its checksum.
const version = 'd50d12f162efc7bde4ce60f64b03949c56c9f317'
const cache = path.join(homedir(), '.cache', 'fledgent-fonts', version.slice(0, 8))

/** All of them have the letters of Vietnamese and stand under the Open Font License. */
export const catalog = {
  Anton: {
    dir: 'anton',
    kb: 167,
    note: 'heavy condensed poster letters, news and protest',
    files: [
      {
        file: 'Anton-Regular.ttf',
        weight: '400',
        sha: 'a4ba3a92350ebb031da0cb47630ac49eb265082ca1bc0450442f4a83ab947cab',
      },
    ],
    licence: 'ee67e6ee22790b7929f1a3769ca2801d565c64b5a9096942c1adf5596de9c9e4',
  },
  'League Gothic': {
    dir: 'leaguegothic',
    kb: 64,
    note: 'American condensed gothic of 1903, narrow to normal',
    files: [
      {
        file: 'LeagueGothic[wdth].ttf',
        weight: '400',
        stretch: '75% 100%',
        sha: '3b0e998c9a0034222394ffecdd383e6948259ad037b95555b139a217629ce1d0',
      },
    ],
    licence: '44778c339892f79188c60b7471485dd5af92c59351c7f9629a00fc625c6cae5d',
  },
  Archivo: {
    dir: 'archivo',
    kb: 1367,
    note: 'grotesque in all weights and widths: Swiss posters, information',
    files: [
      {
        file: 'Archivo[wdth,wght].ttf',
        weight: '100 900',
        stretch: '62% 125%',
        sha: '0e094a7d3c7c4c25cf1310c4b30014f1dae9332220b1c2c88f4fa996f0b05053',
      },
      {
        file: 'Archivo-Italic[wdth,wght].ttf',
        weight: '100 900',
        style: 'italic',
        stretch: '62% 125%',
        sha: '305d13b4eb80e62f7d517f78d7c045250d977552a420f2dbed906f314e761305',
      },
    ],
    licence: '108b4e57c9c796d3d38d0428ca7ee39de47ad93187302718d9b2d8864b9b716b',
  },
  'Bricolage Grotesque': {
    dir: 'bricolagegrotesque',
    kb: 399,
    note: 'uneven French grotesque, friendly and of today',
    files: [
      {
        file: 'BricolageGrotesque[opsz,wdth,wght].ttf',
        weight: '200 800',
        stretch: '75% 100%',
        sha: '413e7357809ddd12fd80a96a8a396de0e401638d4acd3cb3e37532f0472ac682',
      },
    ],
    licence: '4b5a7d8f37f5602621c8a8d7358a6a2e71317e6c231c661e15aef0275d3e07ba',
  },
  Unbounded: {
    dir: 'unbounded',
    kb: 760,
    note: 'very wide and round, 1970s and electronic music',
    files: [
      {
        file: 'Unbounded[wght].ttf',
        weight: '200 900',
        sha: '323b511be380c8d474ef030686b71aedde501f8d9cd46da558b7c40454372c3f',
      },
    ],
    licence: '31e5d4e83955e7103c34570dd49b0570ef490800bd65b42923c0dd02445263b3',
  },
  'Alfa Slab One': {
    dir: 'alfaslabone',
    kb: 95,
    note: 'fat slab of the 19th century, wood type, circus, market',
    files: [
      {
        file: 'AlfaSlabOne-Regular.ttf',
        weight: '400',
        sha: '28664afa698a3393bd5a29eec750230a0645c5301d62200e5f2d3a027fb2299d',
      },
    ],
    licence: 'e315abc82a78710c7242e2f2e6529651fd631d4d50e6ad98ea194f9b54c3d701',
  },
  Rokkitt: {
    dir: 'rokkitt',
    kb: 130,
    note: 'geometric slab of about 1930, machines and sport',
    files: [
      {
        file: 'Rokkitt[wght].ttf',
        weight: '100 900',
        sha: '737b2881d2e98f85424b473ab049da3216289a1f84266becb972c87664de2b40',
      },
    ],
    licence: '31501a9490dce395cdb40015237d3684186b79f81dd6a31442d669eb7da81066',
  },
  Bungee: {
    dir: 'bungee',
    kb: 116,
    note: 'letters of shop signs, only capitals',
    files: [
      {
        file: 'Bungee-Regular.ttf',
        weight: '400',
        sha: 'c4f5361ce120af3e6b9156d0bf379fa19cda2ea0cd18ac01fd99596c6bf66e3f',
      },
    ],
    licence: 'd5787a50dde5be6c6daecab9ed459939b1bc37cff0d0e00257eaf1ec2cf4c16c',
  },
  Phudu: {
    dir: 'phudu',
    kb: 126,
    note: 'hand-painted Vietnamese street signs, only capitals',
    files: [
      {
        file: 'Phudu[wght].ttf',
        weight: '300 900',
        sha: '56dfb12f5f7b6a851f3638cf975d7733fbcaba0a8f81865513f025730e3536a0',
      },
    ],
    licence: '907fa104d1ab720c2d698e51035593f5e6ea5283bd34a6c7cbdad5d6715e68de',
  },
  'Big Shoulders Stencil': {
    dir: 'bigshouldersstencil',
    kb: 322,
    note: 'cut stencil, crates, industry, brutal',
    files: [
      {
        file: 'BigShouldersStencil[opsz,wght].ttf',
        weight: '100 900',
        sha: '758ec880296a8bdaf736a31fc57e90fa16673d8c357efc3c36bdb6582d625f0a',
      },
    ],
    licence: 'fbc746aabf0eb1847dfd92e2efc4596d79fa897d60b8e64062a22f585508fb3f',
  },
  'Josefin Sans': {
    dir: 'josefinsans',
    kb: 116,
    note: 'geometric with a low waist, Art Deco of the 1920s',
    files: [
      {
        file: 'JosefinSans[wght].ttf',
        weight: '100 700',
        sha: '9255abdb5f393bc51e101abbd07a716a977fd3e15472b1b84b260f426a342bfd',
      },
    ],
    licence: 'aee5a4081e8a52f80428b30f178b719d115f18dad3e1fa15a986163e1078a85b',
  },
  Philosopher: {
    dir: 'philosopher',
    kb: 216,
    note: 'Art Nouveau, soft capitals',
    files: [
      {
        file: 'Philosopher-Regular.ttf',
        weight: '400',
        sha: 'e1cba0b5003b5694f1d6cc0fbe629f78362ad38a9ffd4d0cb7abfd9698a575ed',
      },
      {
        file: 'Philosopher-Bold.ttf',
        weight: '700',
        sha: '2277c78b95657274b949f40b64b58d18fe7bbe0ec968c104d38906ec700024ea',
      },
    ],
    licence: 'f1e511c19c29907ff2e7a3a575e7fa4cbbf5cedf551a0044db74cf4dc52fde89',
  },
  'Yeseva One': {
    dir: 'yesevaone',
    kb: 105,
    note: 'round high contrast, opera, perfume, about 1910',
    files: [
      {
        file: 'YesevaOne-Regular.ttf',
        weight: '400',
        sha: '88362b33820f0011e163e67b1d570fecd442aa8c05eaac89d5162f9c40d9dac3',
      },
    ],
    licence: 'ab592d1abca19428b89d851706fa7815ec25139c6affb45d366577ca63fb91b7',
  },
  Chonburi: {
    dir: 'chonburi',
    kb: 166,
    note: 'wide Didone, fashion and magazines',
    files: [
      {
        file: 'Chonburi-Regular.ttf',
        weight: '400',
        sha: 'aa0dac4df08af10785ba1dc10121492227f8e4288f0a23d11dd1d1f5a7f6ebfa',
      },
    ],
    licence: '74584d937293a9cacdcd2eb05851b71aa1527901c18b87961d2f877c77a1b486',
  },
  Calistoga: {
    dir: 'calistoga',
    kb: 268,
    note: 'brush lettering of the 1950s, diners and labels',
    files: [
      {
        file: 'Calistoga-Regular.ttf',
        weight: '400',
        sha: '85a5accb2453368357d432fd0edf4701545cac7551946711c06085677fd1399f',
      },
    ],
    licence: '8b3204f5a3ae2e3276e66c84fbbb247ff6daa35a3a10b88f20d60852674cbb12',
  },
  Fraunces: {
    dir: 'fraunces',
    kb: 352,
    note: 'soft old style, 1970s covers and packages',
    files: [
      {
        file: 'Fraunces[SOFT,WONK,opsz,wght].ttf',
        weight: '100 900',
        sha: '177ff6c0f14e5550a3c624247cd1189611d4eb65d000b14944c63d967958abbb',
      },
    ],
    licence: 'bdf4c22802eaf804f998195871c6b8938aac2ac14b2d78a8bd66a6f1eced833b',
  },
  'Old Standard TT': {
    dir: 'oldstandardtt',
    kb: 771,
    note: 'printed science and law of about 1900',
    files: [
      {
        file: 'OldStandard-Regular.ttf',
        weight: '400',
        sha: '42717a1280b523a506ca2b0285cca380e77fe214b1f6e3d75a8b925005f19eac',
      },
      {
        file: 'OldStandard-Italic.ttf',
        weight: '400',
        style: 'italic',
        sha: '4b9522f4711317fc06e2413a58b4662c249cb707df193d682b9d640e365ef564',
      },
      {
        file: 'OldStandard-Bold.ttf',
        weight: '700',
        sha: '7d831e9d799ad23ee98e889381a9db2a283b2dac7f228dd5c06071decb9c54db',
      },
    ],
    licence: '4faa2d9e2ce0a4b5b37e62ee6fafe474a539b31578f7214ed97cc3503aeb8ebd',
  },
  'EB Garamond': {
    dir: 'ebgaramond',
    kb: 1568,
    note: 'book type of the 16th century',
    files: [
      {
        file: 'EBGaramond[wght].ttf',
        weight: '400 800',
        sha: 'ef9512f92f6d579e5dc75af59a5a4b1b8b47d2eda89e00b954d44520e5369027',
      },
      {
        file: 'EBGaramond-Italic[wght].ttf',
        weight: '400 800',
        style: 'italic',
        sha: 'bba2c4499c93c9612b90b9825d32b07da52fce2fe57562a1eb6b833553f93c4e',
      },
    ],
    licence: '0985066662eb755ed3683ae5482a81a9195b49ce3f7e165cc2388b3dbece7dd7',
  },
  Spectral: {
    dir: 'spectral',
    kb: 786,
    note: 'light text serif for reading, good in a CV',
    files: [
      {
        file: 'Spectral-Regular.ttf',
        weight: '400',
        sha: 'c89021dc20720c8d0dcf40b0b2f6e00c13665fa8041717f581396f51b8c78f5d',
      },
      {
        file: 'Spectral-Italic.ttf',
        weight: '400',
        style: 'italic',
        sha: '7ec97244259db4008c4b1224c7914e5371c797c0044af9d85c2d761ba0e5f787',
      },
      {
        file: 'Spectral-SemiBold.ttf',
        weight: '600',
        sha: '5f86915a744832ecf6e4a17ab04bea091b9fa992ef5164ff65ae34c1da2fe94b',
      },
    ],
    licence: '501d6ceca8e552630fe3aa9442b9a818565680a1a2f79f3fb8c13d6f309a9e98',
  },
  'Be Vietnam Pro': {
    dir: 'bevietnampro',
    kb: 534,
    note: 'plain sans made for Vietnamese, good in a CV',
    files: [
      {
        file: 'BeVietnamPro-Regular.ttf',
        weight: '400',
        sha: 'cd1ef6e9d7db28ad5cdb88a65ccbe693870e60d340b791f349d248342b4fe4c3',
      },
      {
        file: 'BeVietnamPro-Italic.ttf',
        weight: '400',
        style: 'italic',
        sha: 'a33ebb3f68e0e260a7d3874d64259ad309971a2daf969e7ce5f444d70bce535f',
      },
      {
        file: 'BeVietnamPro-SemiBold.ttf',
        weight: '600',
        sha: 'bd8e27eb02720b9d91e59e4f10a90878643219f25ce6a8d9a4f06a8a88d3bb71',
      },
      {
        file: 'BeVietnamPro-ExtraBold.ttf',
        weight: '800',
        sha: '44dbfa01553d227bec76ba6446c5618870a76a4a3297f41630dde859d0650d02',
      },
    ],
    licence: '6b7f8f73609a25ea78c891e34cf37b06f8a676b7ea986e941e43b009110f2a85',
  },
  'IBM Plex Sans Condensed': {
    dir: 'ibmplexsanscondensed',
    kb: 332,
    note: 'narrow text for facts, tables and a CV',
    files: [
      {
        file: 'IBMPlexSansCondensed-Regular.ttf',
        weight: '400',
        sha: 'e7437c072eef2ef592ae6f2beb0000446287385907abb57ac1cf07bcbaa2aa33',
      },
      {
        file: 'IBMPlexSansCondensed-Italic.ttf',
        weight: '400',
        style: 'italic',
        sha: 'a0320e60c17926c4e210dfdb3b1a346991f35f83b471daf55537ee79cbcb7c7f',
      },
      {
        file: 'IBMPlexSansCondensed-SemiBold.ttf',
        weight: '600',
        sha: 'a081ca60548aea14100757a2d6fe71ca60fd90ebce779c9a8ae5a0c8fb4526d4',
      },
    ],
    licence: '7e6b2818edbd8f6a01ae80641cc8f16a51080d08fb4e532be3a0b6f74adb07da',
  },
  'IBM Plex Mono': {
    dir: 'ibmplexmono',
    kb: 269,
    note: 'typewriter and machine text',
    files: [
      {
        file: 'IBMPlexMono-Regular.ttf',
        weight: '400',
        sha: '6a3412f058c7d8dfd9170c41e85ade48e5156ecb89356110ca57a0a27734af46',
      },
      {
        file: 'IBMPlexMono-SemiBold.ttf',
        weight: '600',
        sha: 'd3c38e55c78f5b0f28009fddba4834ec503278936a5986032424c9bd2d23aa46',
      },
    ],
    licence: '7e6b2818edbd8f6a01ae80641cc8f16a51080d08fb4e532be3a0b6f74adb07da',
  },
  Charm: {
    dir: 'charm',
    kb: 271,
    note: 'calligraphy with a flat pen, invitations',
    files: [
      {
        file: 'Charm-Regular.ttf',
        weight: '400',
        sha: 'daae102e411243377016dbeb8cb9d53087d13074064fe79658afa966a9ac330e',
      },
      {
        file: 'Charm-Bold.ttf',
        weight: '700',
        sha: '6e1fa92fda7ab74fcce8ed5d7a9de10a0fb43d777590e8ef9f6931da6e932481',
      },
    ],
    licence: '41423e9e1d0ea79d0e78bd5fe9e0b27f4c23140706f5dfbfe116839c83aae91c',
  },
  'Patrick Hand': {
    dir: 'patrickhand',
    kb: 210,
    note: 'neat handwriting for notes',
    files: [
      {
        file: 'PatrickHand-Regular.ttf',
        weight: '400',
        sha: '0f173b3e6cb6d1af25babf7f0057c5ac4ee11f9992b0469bb817e967ef4ad0fc',
      },
    ],
    licence: '377f4f9c19e935228552478eb68cc2ed82910988a60ba60e2ac73b09f32d02d1',
  },
}
const short = (file) => file.replace(/\[.*\]/, '').toLowerCase()

async function bring(dir, file, sha) {
  const place = path.join(cache, dir + '-' + short(file))
  const fits = (data) => createHash('sha256').update(data).digest('hex') === sha
  if (fs.existsSync(place) && fits(fs.readFileSync(place))) return place
  const url = `https://raw.githubusercontent.com/google/fonts/${version}/ofl/${dir}/${encodeURIComponent(file)}`
  let data
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(60000) })
    if (!answer.ok) throw Error('the server answers ' + answer.status)
    data = Buffer.from(await answer.arrayBuffer())
  } catch (e) {
    fail(`The font could not be fetched (${e.message}). Use a font of this computer instead: ${url}`)
  }
  if (!fits(data)) fail('This font file is not the expected one, so it was not used: ' + url)
  fs.mkdirSync(cache, { recursive: true })
  fs.writeFileSync(place, data)
  return place
}

export const findFont = (name) =>
  Object.keys(catalog).find((x) => x.toLowerCase() === String(name).trim().toLowerCase())

/** The files of a font, and the CSS that loads them from `folder`. */
export async function bringFont(name, folder) {
  const { dir, files, licence } = catalog[name]
  const got = await Promise.all(
    files.map(async (f) => {
      const from = await bring(dir, f.file, f.sha)
      const css = `@font-face { font-family: '${name}'; src: url('${folder}${short(f.file)}'); font-weight: ${f.weight};${f.style ? ' font-style: italic;' : ''}${f.stretch ? ` font-stretch: ${f.stretch};` : ''} }`
      return { from, name: short(f.file), css }
    }),
  )
  return { files: got, licence: await bring(dir, 'OFL.txt', licence) }
}

/** Copies a font next to a page and adds it to `fonts/fonts.css`. */
export async function addFont(name, dir) {
  const { files, licence } = await bringFont(name, ''),
    to = path.join(dir, 'fonts'),
    list = path.join(to, 'fonts.css')
  fs.mkdirSync(to, { recursive: true })
  for (const f of files) fs.copyFileSync(f.from, path.join(to, f.name))
  fs.copyFileSync(licence, path.join(to, `OFL-${catalog[name].dir}.txt`))
  const old = fs.existsSync(list) ? fs.readFileSync(list, 'utf8') : ''
  const fresh = files.map((f) => f.css).filter((line) => !old.includes(line))
  fs.writeFileSync(list, old + fresh.map((line) => line + '\n').join(''))
}

/** Reads the names of a font file and the characters it has. */
function readFile(file) {
  const d = fs.readFileSync(file)
  const tag = (at) => d.toString('latin1', at, at + 4)
  const starts =
    tag(0) === 'ttcf'
      ? Array.from({ length: Math.min(8, d.readUInt32BE(8)) }, (_, i) => d.readUInt32BE(12 + i * 4))
      : [0]
  return starts.flatMap((start) => {
    const table = {}
    for (let i = 0; i < d.readUInt16BE(start + 4); i++)
      table[tag(start + 12 + i * 16)] = d.readUInt32BE(start + 20 + i * 16)
    if (!table.name || !table.cmap) return []
    const names = {}
    for (let i = 0; i < d.readUInt16BE(table.name + 2); i++) {
      const at = table.name + 6 + i * 12,
        id = d.readUInt16BE(at + 6)
      if (d.readUInt16BE(at) !== 3 || d.readUInt16BE(at + 4) !== 0x409 || ![1, 16].includes(id)) continue
      const from = table.name + d.readUInt16BE(table.name + 4) + d.readUInt16BE(at + 10)
      names[id] = Buffer.from(d.subarray(from, from + d.readUInt16BE(at + 8)))
        .swap16()
        .toString('utf16le')
    }
    const ranges = []
    for (let i = 0; i < d.readUInt16BE(table.cmap + 2); i++) {
      const at = table.cmap + d.readUInt32BE(table.cmap + 8 + i * 8),
        format = d.readUInt16BE(at)
      if (format === 12)
        for (let k = 0, g = at + 16; k < d.readUInt32BE(at + 12); k++, g += 12)
          ranges.push([d.readUInt32BE(g), d.readUInt32BE(g + 4)])
      if (format === 4) {
        const double = d.readUInt16BE(at + 6)
        for (let k = 0; k < double; k += 2)
          ranges.push([d.readUInt16BE(at + 16 + double + k), d.readUInt16BE(at + 14 + k)])
      }
    }
    return [{ family: names[16] ?? names[1], ranges }]
  })
}

/** Families of this computer that have every character of the text. */
export function localFonts(text) {
  const env = process.env,
    home = homedir()
  const folders =
    process.platform === 'win32'
      ? [env.WINDIR + '/Fonts', env.LOCALAPPDATA + '/Microsoft/Windows/Fonts']
      : process.platform === 'darwin'
        ? ['/System/Library/Fonts', '/Library/Fonts', home + '/Library/Fonts']
        : ['/usr/share/fonts', '/usr/local/share/fonts', home + '/.local/share/fonts', home + '/.fonts']
  const need = [...new Set([...text])].map((c) => c.codePointAt(0)).filter((c) => c > 32)
  const found = new Set()
  for (const folder of folders.filter((x) => fs.existsSync(x)))
    for (const name of fs.readdirSync(folder, { recursive: true })) {
      if (!/\.(ttf|otf|ttc)$/i.test(name)) continue
      try {
        for (const { family, ranges } of readFile(path.join(folder, name)))
          if (family && need.every((c) => ranges.some(([a, b]) => c >= a && c <= b))) found.add(family)
      } catch {
        // A broken or unusual font is not worth stopping for.
      }
    }
  return [...found].sort((a, b) => a.localeCompare(b))
}
