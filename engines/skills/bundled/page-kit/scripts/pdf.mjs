/*
 * Two things for the PDF files that Chrome writes: reads the text in the order in which another
 * program finds it, and adds the bleed, the size after cutting and the crop marks for a printer.
 */
import zlib from 'node:zlib'

/** Reads values one after the other: from the objects of a file, or from the drawing of a page. */
function reader(text, p = 0) {
  const space = () => {
    while (/[\s\0]/.test(text[p] ?? '')) p++
  }
  const until = (end, step) => {
    for (space(); p < text.length && !text.startsWith(end, p); space()) step()
    p += end.length
  }
  const value = () => {
    space()
    const rest = text.slice(p, p + 200),
      take = (m) => ((p += m[0].length), m)
    let m
    if (rest.startsWith('<<')) {
      p += 2
      const out = {}
      until('>>', () => {
        const key = value()
        out[String(key).slice(1)] = value()
      })
      return out
    }
    if (rest[0] === '[') {
      p++
      const out = []
      until(']', () => out.push(value()))
      return out
    }
    if (rest[0] === '<') {
      const end = text.indexOf('>', p),
        hex = text.slice(p + 1, end)
      p = end + 1
      return Buffer.from(hex.length % 2 ? hex + '0' : hex, 'hex')
    }
    if (rest[0] === '(') {
      // The texts of Chrome are written in hex. This one is only skipped, with its escapes.
      const from = p
      for (let depth = 0; p < text.length; p++) {
        if (text[p] === '\\') p++
        else if (text[p] === '(') depth++
        else if (text[p] === ')' && --depth === 0) break
      }
      return Buffer.from(text.slice(from + 1, p++), 'latin1')
    }
    if ((m = /^(\d+) \d+ R\b/.exec(rest))) return { ref: Number(take(m)[1]) }
    if ((m = /^\/[^\s/<>[\]()%]*/.exec(rest))) return take(m)[0]
    if ((m = /^[-+]?(?:\d+\.?\d*|\.\d+)/.exec(rest))) return Number(take(m)[0])
    return { word: take(/^[A-Za-z'"*]+[01]?|^[^]/.exec(rest))[0] }
  }
  return { value, at: () => p, end: () => (space(), p >= text.length) }
}

/** The objects of the file. Values: numbers, `{ ref }`, `/Name`, strings as Buffer. */
export function openPdf(bytes) {
  const text = bytes.toString('latin1'),
    start = Number(text.match(/startxref\s+(\d+)\s+%%EOF\s*$/)?.[1])
  if (!start || !text.startsWith('xref', start)) throw Error('This PDF was not written by Chrome.')
  // A file that was changed has several lists of objects. The last one counts.
  const places = new Map()
  let trailer
  for (let at = start, before; at !== undefined; at = before) {
    at += 4
    for (let m; (m = /^\s*(\d+) (\d+)\s*\n/.exec(text.slice(at, at + 40))); ) {
      at += m[0].length
      for (let i = 0; i < Number(m[2]); i++, at += 20) {
        const number = Number(m[1]) + i
        if (text[at + 17] === 'n' && !places.has(number))
          places.set(number, Number(text.slice(at, at + 10)))
      }
    }
    const found = reader(text, text.indexOf('trailer', at) + 7).value()
    trailer ??= found
    before = found.Prev
  }
  const read = (from) => reader(text, from)
  const get = (x) => {
    if (x?.ref === undefined) return x
    const from = places.get(x.ref)
    return read(text.indexOf('obj', from) + 3).value()
  }
  const stream = (x) => {
    const r = read(text.indexOf('obj', places.get(x.ref)) + 3),
      head = r.value(),
      from = text.indexOf('stream', r.at()) + 6,
      body = from + (text[from] === '\r' ? 2 : 1)
    const data = bytes.subarray(body, body + get(head.Length))
    return head.Filter === '/FlateDecode' ? zlib.inflateSync(data) : data
  }
  const pages = []
  const walk = (ref) => {
    const node = get(ref)
    if (node.Type === '/Pages') for (const kid of node.Kids) walk(kid)
    else pages.push({ ref: ref.ref, node })
  }
  walk(get(trailer.Root).Pages)
  return { bytes, text, start, trailer, pages, places, get, stream }
}

/** What the codes of a font stand for, and how wide they are in parts of 1000. */
function readFont(pdf, ref) {
  const font = pdf.get(ref),
    letters = new Map(),
    wide = new Map()
  const u16 = (b) => Buffer.from(b).swap16().toString('utf16le')
  if (font.ToUnicode) {
    const map = pdf.stream(font.ToUnicode).toString('latin1')
    const hex = (x) => Buffer.from(x, 'hex')
    for (const [, part] of map.matchAll(/beginbfchar([^]*?)endbfchar/g))
      for (const [, a, b] of part.matchAll(/<(\w+)>\s*<(\w+)>/g))
        letters.set(parseInt(a, 16), u16(hex(b)))
    for (const [, part] of map.matchAll(/beginbfrange([^]*?)endbfrange/g))
      for (const [, a, b, c] of part.matchAll(/<(\w+)>\s*<(\w+)>\s*<(\w+)>/g))
        for (let i = parseInt(a, 16); i <= parseInt(b, 16); i++) {
          const to = hex(c)
          to.writeUInt16BE(to.readUInt16BE(to.length - 2) + i - parseInt(a, 16), to.length - 2)
          letters.set(i, u16(to))
        }
  }
  const type3 = font.Subtype === '/Type3',
    two = font.Subtype === '/Type0'
  let standard = 0
  if (two) {
    const inner = pdf.get(pdf.get(font.DescendantFonts)[0])
    standard = inner.DW ?? 1000
    const w = pdf.get(inner.W) ?? []
    for (let i = 0; i < w.length; ) {
      const from = w[i]
      if (Array.isArray(w[i + 1])) {
        w[i + 1].forEach((x, k) => wide.set(from + k, x))
        i += 2
      } else {
        for (let c = from; c <= w[i + 1]; c++) wide.set(c, w[i + 2])
        i += 3
      }
    }
  } else (pdf.get(font.Widths) ?? []).forEach((x, k) => wide.set(font.FirstChar + k, x))
  return { type3, two, letter: (c) => letters.get(c), width: (c) => wide.get(c) ?? standard }
}

/**
 * The letters of each page as they stand in the file: `{ text, x, y, size, wide }` in points, y from
 * the top. `drawn` counts fonts that are stored as drawings instead of as a real font.
 */
export function readLetters(pdf) {
  const fonts = new Map()
  let drawn = 0
  const pages = pdf.pages.map(({ node }) => {
    const box = pdf.get(node.MediaBox),
      out = []
    const own = pdf.get(node.Resources)
    const multiply = (a, b) => [
      a[0] * b[0] + a[1] * b[2],
      a[0] * b[1] + a[1] * b[3],
      a[2] * b[0] + a[3] * b[2],
      a[2] * b[1] + a[3] * b[3],
      a[4] * b[0] + a[5] * b[2] + b[4],
      a[4] * b[1] + a[5] * b[3] + b[5],
    ]
    const run = (data, resources, outer, depth) => {
      const list = pdf.get(resources?.Font) ?? {},
        forms = pdf.get(resources?.XObject) ?? {}
      const words = reader(data.toString('latin1'))
      let ctm = outer,
        font,
        size = 1,
        line = [1, 0, 0, 1, 0, 0],
        place = line,
        stack = [],
        args = []
      const write = (bytes) => {
        for (let i = 0; i < bytes.length; i += font.two ? 2 : 1) {
          const code = font.two ? bytes.readUInt16BE(i) : bytes[i],
            m = multiply(place, ctm),
            step = (font.width(code) / 1000) * size
          const high = Math.hypot(m[2], m[3]) * size
          out.push({
            text: font.letter(code) ?? '\ufffd',
            x: m[4],
            y: box[3] - m[5],
            size: high,
            wide: step * Math.hypot(m[0], m[1]),
          })
          place = multiply([1, 0, 0, 1, step, 0], place)
        }
      }
      while (!words.end()) {
        const t = words.value()
        if (!t.word) {
          args.push(t)
          continue
        }
        const w = t.word
        if (w === 'q') stack.push([ctm, font, size])
        else if (w === 'Q') [ctm, font, size] = stack.pop() ?? [ctm, font, size]
        else if (w === 'cm') ctm = multiply(args.slice(-6), ctm)
        else if (w === 'BT') line = place = [1, 0, 0, 1, 0, 0]
        else if (w === 'Tf') {
          const ref = list[args.at(-2).slice(1)]
          if (!fonts.has(ref.ref)) {
            fonts.set(ref.ref, readFont(pdf, ref))
            if (fonts.get(ref.ref).type3) drawn++
          }
          font = fonts.get(ref.ref)
          size = args.at(-1)
        } else if (w === 'Tm') line = place = args.slice(-6)
        else if (w === 'Td') line = place = multiply([1, 0, 0, 1, ...args.slice(-2)], line)
        else if (w === 'Tj') write(args.at(-1))
        else if (w === 'TJ')
          for (const x of args.at(-1))
            typeof x === 'number'
              ? (place = multiply([1, 0, 0, 1, (-x / 1000) * size, 0], place))
              : write(x)
        else if (w === 'Do' && depth < 6) {
          const ref = forms[args.at(-1).slice(1)],
            form = pdf.get(ref)
          if (form?.Subtype === '/Form')
            run(
              pdf.stream(ref),
              pdf.get(form.Resources),
              multiply(form.Matrix ?? [1, 0, 0, 1, 0, 0], ctm),
              depth + 1,
            )
        }
        args = []
      }
    }
    const parts = [pdf.get(node.Contents)].flat().length > 1 ? pdf.get(node.Contents) : [node.Contents]
    run(Buffer.concat(parts.map(pdf.stream)), own, [1, 0, 0, 1, 0, 0], 0)
    return out
  })
  return { pages, drawn }
}
/**
 * Letters as lines of text. A program that reads a file for a company has only the places of the
 * letters, so a gap becomes a space and a jump becomes a new line. `sorted` reads from top to bottom.
 */
export function readLines(letters, sorted) {
  const rows = []
  for (const l of letters) {
    const row = sorted
      ? rows.find((r) => Math.abs(r.y - l.y) < Math.min(r.size, l.size) * 0.35)
      : rows.at(-1) &&
          Math.abs(rows.at(-1).y - l.y) < rows.at(-1).size * 0.35 &&
          l.x > rows.at(-1).end - 2
        ? rows.at(-1)
        : undefined
    if (row) {
      row.list.push(l)
      row.end = l.x + l.wide
    } else rows.push({ y: l.y, size: l.size, end: l.x + l.wide, list: [l] })
  }
  if (sorted) rows.sort((a, b) => a.y - b.y)
  return rows.map(({ y, size, list }) => {
    if (sorted) list.sort((a, b) => a.x - b.x)
    let text = '',
      end
    for (const l of list) {
      if (end !== undefined && l.x - end > l.size * 0.13 && !/\s$/.test(text) && !/^\s/.test(l.text))
        text += ' '
      text += l.text
      end = l.x + l.wide
    }
    return { text: text.replace(/\s+/g, ' ').trim(), y, size, x: list[0].x, end }
  })
}

/**
 * Adds to every page the room around the bleed, the box after cutting and the bleed box, and draws the
 * crop marks in all four inks. The page itself has to be as large as the bleed. Sizes in millimetres.
 */
export function addMarks(pdf, { bleed, room, length, gap }) {
  const mm = 72 / 25.4,
    parts = [pdf.bytes],
    table = new Map()
  let at = pdf.bytes.length,
    last = pdf.trailer.Size
  const add = (number, body) => {
    const data = Buffer.from(`\n${number} 0 obj\n${body}\nendobj`, 'latin1')
    table.set(number, at + 1)
    parts.push(data)
    at += data.length
  }
  const n = (x) => String(Math.round(x * 1000) / 1000)
  for (const { ref, node } of pdf.pages) {
    const [, , w, h] = pdf.get(node.MediaBox),
      b = bleed * mm,
      out = room * mm,
      left = b,
      right = w - b,
      low = b,
      high = h - b,
      from = gap * mm,
      to = (gap + length) * mm
    const lines = []
    for (const x of [left, right])
      lines.push([x, low - from, x, low - to], [x, high + from, x, high + to])
    for (const y of [low, high])
      lines.push([left - from, y, left - to, y], [right + from, y, right + to, y])
    const before = last++,
      after = last++
    const clip = `q 0 0 ${n(w)} ${n(h)} re W n`
    const marks =
      'Q q 1 1 1 1 K 0.25 w ' +
      lines.map(([a, c, d, e]) => `${n(a)} ${n(c)} m ${n(d)} ${n(e)} l S`).join(' ') +
      ' Q'
    add(before, `<</Length ${clip.length}>> stream\n${clip}\nendstream`)
    add(after, `<</Length ${marks.length}>> stream\n${marks}\nendstream`)
    const box = (d) => `[${n(-d)} ${n(-d)} ${n(w + d)} ${n(h + d)}]`
    const from0 = pdf.text.indexOf('obj', pdf.places.get(ref)) + 3,
      old = pdf.text.slice(from0, pdf.text.indexOf('endobj', from0))
    const body = old
      .replace(
        /\/MediaBox\s*\[[^\]]*\]/,
        `/MediaBox ${box(out - b)}\n/BleedBox ${box(0)}\n/TrimBox ${box(-b)}`,
      )
      .replace(/\/Contents\s+(\d+ 0 R)/, `/Contents [${before} 0 R $1 ${after} 0 R]`)
      .trim()
    add(ref, body)
  }
  const list = [...table].sort((a, b) => a[0] - b[0])
  const { Root, Info } = pdf.trailer
  parts.push(
    Buffer.from(
      `\nxref\n0 1\n0000000000 65535 f \n${list.map(([k, p]) => `${k} 1\n${String(p).padStart(10, '0')} 00000 n \n`).join('')}` +
        `trailer\n<</Size ${last}\n/Root ${Root.ref} 0 R${Info ? `\n/Info ${Info.ref} 0 R` : ''}\n/Prev ${pdf.start}>>\nstartxref\n${at + 1}\n%%EOF\n`,
      'latin1',
    ),
  )
  return Buffer.concat(parts)
}
