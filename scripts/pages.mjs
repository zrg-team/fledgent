// Prepare public/ for a static server or GitHub Pages. Keep just one copy
// of the film in Git. Run with node scripts/pages.mjs.
import { copyFileSync, mkdirSync } from 'node:fs'

const output = new URL('../public/media/', import.meta.url)
mkdirSync(output, { recursive: true })
copyFileSync(new URL('../docs/assets/readme/fledgent.mp4', import.meta.url), new URL('fledgent.mp4', output))
