import type { ReactNode } from 'react'

const words =
  'as async await break case catch class const continue def default do elif else enum export extends false finally fn for from func function if impl import in interface let match mod mut new nil None not null of or package pass private pub public raise return self static struct super switch then this throw true True try type undefined use var void while with yield'
const known = new Set(words.split(' '))
/** In these a hash starts a note. In others it is a color, an attribute or a private name. */
const hashed =
  /^(?:py|python|sh|bash|zsh|shell|ps1|powershell|rb|ruby|ya?ml|toml|ini|r|tf|gd|graphql|dockerfile|makefile)$/i
const others =
  /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(\d[\w.]*)\b|([A-Za-z_]\w*)/.source
const slashes = new RegExp(/(\/\*[\s\S]*?\*\/|\/\/.*)|/.source + others, 'gm')
const hashes = new RegExp(/((?<=^|\s)#.*)|/.source + others, 'gm')
/** Colors what is the same in most languages. */
export function Code({ text, lang }: { text: string; lang: string }) {
  if (lang === 'diff')
    return (
      <pre>
        {text.split('\n').map((line, i) => (
          <span key={i} data-tone={line[0] === '+' ? 'more' : line[0] === '-' ? 'less' : undefined}>
            {line + '\n'}
          </span>
        ))}
      </pre>
    )
  if (!lang || /^(te?xt|plain|console|output)$/i.test(lang)) return <pre>{text}</pre>
  const parts: ReactNode[] = []
  let at = 0
  for (const m of text.matchAll(hashed.test(lang) ? hashes : slashes)) {
    const [all, note, quote, number, word] = m
    const tone = note ? 'note' : quote ? 'quote' : number ? 'number' : known.has(word!) ? 'word' : ''
    if (!tone) continue
    parts.push(
      text.slice(at, m.index),
      <span key={m.index} data-tone={tone}>
        {all}
      </span>,
    )
    at = m.index + all.length
  }
  return (
    <pre>
      {parts}
      {text.slice(at)}
    </pre>
  )
}
