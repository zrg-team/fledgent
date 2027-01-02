// Prepare public/ for a static server or GitHub Pages. Keep just one copy
// of the film in Git. Run with node scripts/pages.mjs. With --app, the web version from
// npm run web:build (about 670 MB) goes to public/app, where the page links to it.
import { copyFileSync, cpSync, mkdirSync, rmSync } from 'node:fs'

const output = new URL('../public/media/', import.meta.url)
mkdirSync(output, { recursive: true })
copyFileSync(new URL('../docs/assets/readme/fledgent.mp4', import.meta.url), new URL('fledgent.mp4', output))
if (process.argv.includes('--app')) {
  const app = new URL('../public/app/', import.meta.url)
  rmSync(app, { recursive: true, force: true })
  cpSync(new URL('../trial/web/site/', import.meta.url), app, { recursive: true })
}
