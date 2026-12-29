import { marksIn } from '@fledgent/contracts'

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
