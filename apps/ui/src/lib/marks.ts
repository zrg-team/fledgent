import { marksIn, type Marks } from '@fledgent/contracts'

/** The marks of a text that are in one piece of it, counted from the start of that piece. */
export const within = (marks: Marks, from: number, to = Infinity): Marks =>
  marks.flatMap(([a, b]): Marks => {
    const [x, y] = [Math.max(a, from), Math.min(b, to)]
    return x < y ? [[x - from, y - from]] : []
  })

/** The same text for a narrow line. It begins a few words before the first mark, so that one is seen. */
export function fromMark(text: string, marks: Marks, before = 18): [string, Marks] {
  const first = Math.min(...marks.map(([at]) => at))
  if (!marks.length || first <= 2 * before) return [text, marks]
  const word = text.indexOf(' ', first - before) + 1,
    from = word && word <= first ? word : first
  return ['…' + text.slice(from), within(marks, from - 1)]
}

const name = 'found'
/** Colors the words in what is on the page, without changing the page itself. */
export function markWords(root: HTMLElement | null, words: string[]) {
  // Without it the row is still marked, only not the words in it.
  if (!('highlights' in CSS)) return
  CSS.highlights.delete(name)
  if (!root || !words.length) return
  const ranges: Range[] = []
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (texts.nextNode()) {
    const node = texts.currentNode as Text
    for (const [from, to] of marksIn(node.data, words)) {
      const range = new Range()
      range.setStart(node, from)
      range.setEnd(node, to)
      ranges.push(range)
    }
  }
  if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges))
}
