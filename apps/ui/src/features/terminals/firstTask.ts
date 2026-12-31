import type { Translator } from '@fledgent/i18n'
import { maxTask } from '@fledgent/contracts'
import { names } from '../../lib/clients'
import type { Selection } from '../tasks/SelectHandoff'

export type FirstTask = {
  text: string
  handoff?: { selection: Selection; start: number; end: number }
}

// The complete first message is editable. Keep track of the inserted range
// so removing or switching the handoff preserves the user's own instructions.
export function withHandoff(
  { text, handoff }: FirstTask,
  selection: Selection | undefined,
  t: Translator,
): FirstTask {
  const start = handoff?.start ?? text.length
  const before = text.slice(0, start)
  const after = text.slice(handoff?.end ?? text.length)
  if (!selection) return { text: before + after }
  const { run, body } = selection.note
  const inserted =
    (before ? '\n\n' : '') +
    t('tasks.handoffFrom') +
    ' ' +
    run.title +
    ' (' +
    names[run.client] +
    ')\n' +
    t('tasks.useAsReferenceVerifyCurrent') +
    '\n\n' +
    body.replace(/\r\n?/g, '\n')
  return {
    text: before + inserted + after,
    handoff: { selection, start, end: start + inserted.length },
  }
}

// The client receives its first message as a command-line argument. Long
// handoffs can use the same private attachment transport as other Markdown.
export function firstMessage(
  { text, handoff }: FirstTask,
  t: Translator,
): { task: string; file?: File } {
  const task = text.trim()
  if (task.length <= maxTask || !handoff) return { task }
  const { start, end } = handoff
  const summary = text.slice(start, end).trim()
  if (!summary) return { task }
  return {
    task: [text.slice(0, start).trim(), t('tasks.readHandoffFile'), text.slice(end).trim()]
      .filter(Boolean)
      .join('\n\n'),
    file: new File([summary], 'handoff.md', { type: 'text/markdown' }),
  }
}

export function editFirstTask({ text: old, handoff }: FirstTask, text: string): FirstTask {
  if (!handoff || !text) return { text }
  const { start, end, selection } = handoff
  // The unchanged prefix and suffix locate a paste, deletion or typed edit.
  let left = 0,
    right = old.length
  const delta = text.length - old.length
  while (left < old.length && old[left] === text[left]) left++
  while (right > left && right + delta > left && old[right - 1] === text[right + delta - 1]) right--
  if (left >= end) return { text, handoff }
  if (right <= start) return { text, handoff: { selection, start: start + delta, end: end + delta } }
  if (left <= start && right >= end) return { text }
  const next = { selection, start: Math.min(start, left), end: Math.max(end, right) + delta }
  if (!text.slice(next.start, next.end).trim()) return { text }
  return { text, handoff: next }
}
