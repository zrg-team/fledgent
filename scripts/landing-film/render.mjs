// From the repository root with Playwright and FFmpeg available:
// node scripts/landing-film/render.mjs public/orbit-shop.mp4
// --poster renders the player cover. --proof writes stills to the current directory.
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { score } from './score.mjs'

const output = process.argv[2] ?? '--proof'
const fps = 30
const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch({ channel: process.env.PAGES_CHANNEL })
const temp = mkdtempSync(join(tmpdir(), 'orbit-film-'))
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error(e))
  await page.setContent('<canvas width="1920" height="1080"></canvas>')
  for (const file of ['engine/math', 'world/team', 'world/bits', 'world/signs'])
    await page.addScriptTag({ path: 'public/' + file + '.js' })
  const asset = (file) => readFileSync('public/' + file).toString('base64')
  await page.evaluate(async ([font, logo]) => {
    const face = new FontFace('Inter', 'url(data:font/woff2;base64,' + font + ')', { weight: '100 900' })
    document.fonts.add(await face.load())
    window.mark = new Image()
    mark.src = 'data:image/svg+xml;base64,' + logo
    await mark.decode()
  }, [asset('inter-latin.woff2'), asset('bit.svg')])
  await page.addScriptTag({ path: 'scripts/landing-film/scenes.js' })
  async function frame(time) {
    return Buffer.from(await page.evaluate((t) => draw(t), time), 'base64')
  }
  if (output === '--poster') {
    const poster = await page.evaluate(() => cover())
    writeFileSync('public/orbit-shop.webp', Buffer.from(poster, 'base64'))
  } else if (output === '--proof') {
    for (const t of [3, 9, 15, 21, 24, 32, 40, 49, 57]) writeFileSync('proof-' + t + '.jpg', await frame(t))
  } else {
    const pcm = join(temp, 'score.pcm')
    writeFileSync(pcm, score())
    const encoder = spawn(process.env.FFMPEG || 'ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg', '-i', '-',
      '-f', 's16le', '-ar', '44100', '-ac', '1', '-i', pcm, '-c:v', 'libx264', '-threads', '5', '-preset', 'veryfast',
      '-crf', '17', '-g', '60', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '112k', output,
    ], { stdio: ['pipe', 'ignore', 'inherit'] })
    const exit = once(encoder, 'close')
    encoder.stdin.on('error', (e) => console.error(e.message))
    for (let i = 0; i < 60 * fps; ++i) {
      if (i % (fps * 5) === 0) console.log(i / fps, 'seconds')
      if (!encoder.stdin.write(await frame(i / fps))) await once(encoder.stdin, 'drain')
    }
    encoder.stdin.end()
    const [code] = await exit
    if (code) throw new Error('FFmpeg exited with ' + code)
    console.log('Finished', output)
  }
} finally {
  await browser.close()
  rmSync(temp, { recursive: true })
}
