// Prepare public/ for a static server or GitHub Pages. Keep just one copy
// of the walkthrough recordings in Git. Run with node scripts/pages.mjs.
import { copyFileSync, mkdirSync } from 'node:fs'

const recordings = new URL('../docs/assets/readme/', import.meta.url)
const output = new URL('../public/media/', import.meta.url)
mkdirSync(output, { recursive: true })
for (const name of [
  'fledgent.mp4',
  'bakery-setup.gif',
  'bakery-grow.gif',
  'bakery-team.gif',
  'bakery-review.gif',
]) {
  copyFileSync(new URL(name, recordings), new URL(name, output))
}
