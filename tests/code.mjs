// Reads our own code for the tests that look through all of it.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

/** What is built or downloaded, tests, sample data, and code by others that stays as it is. */
const leftOut = new RegExp(
  [
    '(^|/)(node_modules|target|__pycache__|tests|examples|demo)$',
    '^apps/desktop/src-tauri/(gen|runtime)$',
    '^engines/(skills/bundled|freehand/freehand|learning/(r2s|skilllens|skillopt_sleep))$',
  ].join('|'),
)
/** The files below these folders with such an ending. */
export function sources(folders, ending) {
  const found = folders.flatMap((dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const file = `${dir}/${e.name}`
      if (e.isDirectory()) return leftOut.test(file) ? [] : sources([file], ending)
      return ending.test(e.name) ? [file] : []
    }),
  )
  // Rust can keep the tests of a file in one of their own, and only that file says so.
  const tests = new Set(found.filter((f) => f.endsWith('.rs')).flatMap(testsOf))
  return found.filter((file) => !tests.has(file))
}
function testsOf(file) {
  const main = /(^|\/)(mod|lib|main)\.rs$/.test(file)
  const dir = main ? path.posix.dirname(file) : file.slice(0, -'.rs'.length)
  const named = /#\[cfg\(test\)\]\s+(?:pub(?:\(\w+\))? )?mod (\w+);/g
  return [...fs.readFileSync(file, 'utf8').matchAll(named)].map((m) => `${dir}/${m[1]}.rs`)
}

/**
 * What a file says without its comments and tests: `{ line, text, quoted }`. `quoted` is true for
 * what stands in quotes, and `before` is the code in front of that.
 */
export function partsOf(file) {
  const code = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
  if (/\.(tsx?|m?js)$/.test(file)) return scriptParts(file, code)
  const kind = file.slice(file.lastIndexOf('.') + 1)
  return tokenParts(code, tokens[kind] ?? tokens.css)
}
/** The syntax tree has no comments. `node` is the part in it. */
function scriptParts(file, code) {
  const kind = { tsx: 'TSX', ts: 'TS' }[file.split('.').pop()] ?? 'JS'
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind[kind])
  const parts = []
  const each = (node) => {
    if (typeof node.text === 'string') {
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1
      parts.push({ line, text: node.text, quoted: !ts.isIdentifier(node), node })
    }
    ts.forEachChild(node, each)
  }
  ts.forEachChild(source, each)
  return parts
}
/** A comment, or a string, or anything else. */
const tokens = {
  rs: /(?<comment>\/\/.*|\/\*[^]*?\*\/)|(?<string>b?r(#*)"[^]*?"\3|b?"(?:\\[^]|[^"\\])*")|'(?:\\.[^']*|[^\\'])'|#\[cfg\(test\)\]|\w+|[^]/gu,
  py: /(?<comment>#.*|"""[^]*?""")|(?<string>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\w+|[^]/gu,
  css: /(?<comment>\/\*[^]*?\*\/|<!--[^]*?-->)|\w+|[^]/gu,
}
function tokenParts(code, pattern) {
  const parts = []
  let line = 1,
    text = '',
    // How many brackets are open in the test that is left out.
    test
  const end = () => {
    if (text.trim()) parts.push({ line, text: text.trim(), quoted: false })
    text = ''
  }
  for (const { 0: token, groups } of code.matchAll(pattern)) {
    if (token === '#[cfg(test)]') test = 0
    else if (test !== undefined) {
      if (/^[([{]$/.test(token)) test++
      else if (/^[)\]}]$/.test(token)) test--
      if (!test && /^[;}]$/.test(token)) test = undefined
    } else if (groups.string) {
      parts.push({
        line,
        text: groups.string.replace(/^\w*#*["']|["']#*$/g, ''),
        quoted: true,
        before: text.trim(),
      })
      text += '""'
    } else if (token === '\n') end()
    else if (!groups.comment) text += token
    line += token.split('\n').length - 1
  }
  end()
  return parts
}

/**
 * What was found may only stand where an exception allows it: `[file, text, why]`. An exception that
 * is not needed any more has to go. In the name of a file `*` is any name.
 */
export function onlyWhere(exceptions, found, advice) {
  const rules = exceptions.map(([file, text, why]) => {
    const name = file.replaceAll('.', '[.]').replaceAll('*', '[^/]+')
    return { at: new RegExp(`^${name}$`), text, why: `${file}: ${why}`, needed: false }
  })
  const loose = found.filter(({ file, text }) => {
    const own = rules.filter((r) => r.at.test(file) && r.text.test(text))
    for (const r of own) r.needed = true
    return !own.length
  })
  const shown = loose.map(({ file, line, text }) => `${file}:${line} ${text.trim()}`)
  assert.deepEqual(shown, [], advice)
  const old = rules.filter((r) => !r.needed).map((r) => r.why)
  assert.deepEqual(old, [], 'These exceptions are not needed any more')
}
