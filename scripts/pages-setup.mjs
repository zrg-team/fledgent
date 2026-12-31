// The page simulates how a project is added. It uses the same rules as the app, so that it looks the same.
// Run "node scripts/pages-setup.mjs" when the setup of the app looks different, and check the page.
import { readFileSync, writeFileSync } from 'node:fs'

const styles = new URL('../apps/ui/src/styles/', import.meta.url),
  target = new URL('../public/window/', import.meta.url)
const read = (name) => readFileSync(new URL(name, styles), 'utf8').replace(/\r\n/g, '\n')

/** The rules of a file, each with its comment. Blocks like @media stay in one piece. */
function rules(css) {
  const list = []
  let from = 0,
    deep = 0
  for (let i = 0; i < css.length; i++) {
    if (css.startsWith('/*', i)) i = css.indexOf('*/', i) + 1
    else if (css[i] === '{') deep++
    else if (css[i] === '}' && --deep === 0) {
      list.push(css.slice(from, i + 1).trim())
      from = i + 1
    }
  }
  return list
}
const bare = (rule) => rule.replace(/\/\*[\s\S]*?\*\//g, '').trim()
const pick = (name, wanted) => rules(read(name)).filter((r) => wanted.test(bare(r)))

// What only the whole app has: its frame, its notices and the details beside the list.
const setup = rules(read('onboarding.css')).filter((r) => !/^(\.app:has|body:has)/.test(bare(r)))
const css = [
  ...setup,
  ...pick('setup.css', /^\.obWhat/),
  ...pick('features.css', /^\.artShelf/),
  ...rules(read('bit.css')).filter((r) => !bare(r).startsWith("[data-scheme='light']")),
]
  .join('\n')
  // Comments are for people who change the app.
  .replace(/\/\*[\s\S]*?\*\/\n?/g, '')
writeFileSync(
  new URL('setup.css', target),
  '/* Written by scripts/pages-setup.mjs from the styles of the app. Do not change it here. */\n' + css + '\n',
)

const names = `arrow-left arrow-right arrow-up blocks brain cable check chevron-right chevron-left clock-3 download
  file-text folder folder-open folder-plus graduation-cap hard-drive house list list-checks monitor pencil plus
  scale scroll-text search share-2 undo-2 x refresh-cw sparkles`.split(/\s+/)
const icons = []
for (const name of names) {
  const { __iconNode } = await import(new URL(`../node_modules/lucide-react/dist/esm/icons/${name}.mjs`, import.meta.url))
  const inner = __iconNode
    .map(([tag, { key: _, ...all }]) => `<${tag} ${Object.entries(all).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`)
    .join('')
  icons.push(`  '${name}': '${inner}',`)
}
writeFileSync(
  new URL('icons.js', target),
  '// Written by scripts/pages-setup.mjs. Icons: Lucide, ISC license, https://lucide.dev\nFl.icons = {\n' + icons.join('\n') + '\n}\n',
)
console.log(css.length, 'characters of styles,', icons.length, 'icons')
