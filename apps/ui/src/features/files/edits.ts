import type { EditorSelection, Text } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import type { FileVersion, ProjectFile } from '@fledgent/contracts'

type Write = (id: string, path: string, revision: string, text: string) => Promise<FileVersion>
export type Draft = {
  file: ProjectFile
  base: Text
  doc: Text
  separator: string
  saving?: boolean
  checkpoint?: Text
  resume?: {
    selection: EditorSelection
    history: unknown
    scroll: ReturnType<EditorView['scrollSnapshot']>
  }
}

/** Keep only projects with unsaved documents when leaving the Files tab. */
const pending = new Map<string, Edits>()
export const hasEdits = () => pending.size > 0
export const editsFor = (id: string, write: Write) => pending.get(id) ?? new Edits(id, write)

export class Edits {
  private drafts = new Map<string, Draft>()
  changed?: (saved?: ProjectFile) => void

  constructor(
    private id: string,
    private write: Write,
  ) {}

  paths() {
    return new Set(this.drafts.keys())
  }
  get size() {
    return this.drafts.size
  }
  get(path: string) {
    return this.drafts.get(path)
  }
  /** CodeMirror shares unchanged lines. Compare with the saved document without serializing it. */
  change(file: ProjectFile, before: Text, doc: Text, separator: string) {
    const old = this.get(file.path)
    const draft = old ?? { file, base: before, doc, separator }
    draft.doc = doc
    if (!draft.saving && doc.eq(draft.base)) {
      this.discard(file.path)
    } else if (!old) {
      this.drafts.set(file.path, draft)
      pending.set(this.id, this)
      this.changed?.()
    }
  }
  private remove(path: string) {
    this.drafts.delete(path)
    if (!this.drafts.size) pending.delete(this.id)
  }
  discard(path: string) {
    const draft = this.get(path)
    if (!draft || draft.saving) return
    this.remove(path)
    this.changed?.()
  }
  /** A second Save queues the requested snapshot. Typing after Save stays unsaved, even if
   * the first write is still in flight. Each write uses the revision returned by the last. */
  async save(path: string) {
    const draft = this.get(path)
    if (!draft) return
    draft.checkpoint = draft.doc
    if (draft.saving) return
    draft.saving = true
    let saved: ProjectFile | undefined
    try {
      while (!draft.checkpoint.eq(draft.base)) {
        const snapshot = draft.checkpoint
        const { source } = draft.file
        if (!source || !('text' in source)) return
        const text = snapshot.sliceString(0, snapshot.length, draft.separator)
        const { revision, size, stamp } = await this.write(this.id, path, source.revision, text)
        draft.base = snapshot
        saved = draft.file = { ...draft.file, stamp, size, source: { text, revision } }
      }
    } finally {
      draft.saving = false
      draft.checkpoint = undefined
      if (draft.doc.eq(draft.base)) this.remove(path)
      this.changed?.(saved)
    }
  }
}
