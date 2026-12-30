import type { Text as Document } from '@codemirror/state'
import type { ProjectFile } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { CodeXml, Eye, FileCode, Image, Images, Pencil, Save, Search, WrapText } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Choices } from '../../components/Choices'
import { Confirm } from '../../components/Confirm'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { keyName } from '../../lib/keys'
import { part } from '../../lib/part'
import { demo, files, preview } from '../../services/api'
import { fileOf, folderOf, listeners } from '../preview/model'
import { Tool, Toolbar, type Others } from '../preview/Toolbar'
import { Viewer } from '../preview/Viewer'
import { Large } from './Large'

const Editor = part(() => import('./Editor').then((m) => m.Editor))

/** Retain only unsaved documents, in memory, across project and tab changes. */
type Draft = { file: ProjectFile; doc: Document; separator: string }
export const drafts = new Map<string, Map<string, Draft>>()
window.addEventListener('beforeunload', (event) => {
  if (drafts.size) event.preventDefault()
})

type Props = {
  ctx: Ctx
  file: ProjectFile
  line?: number
  others: Others
  saved: (file: ProjectFile) => void
  changed: () => void
  reload: () => void
}

export function Reader({ ctx, file, line, others, saved, changed, reload }: Props) {
  const { t, fmt, locale } = useI18n()
  const id = ctx.a.id
  const { path, source } = file
  const name = fileOf(path)
  const draft = drafts.get(id)?.get(path)
  const [edit, editing] = useState(!!draft)
  const [saving, wait] = useState(false)
  const [problem, fail] = useState<Text>()
  const [discard, confirm] = useState(false)
  const [wrap, wrapLines] = useState(false)
  const [gallery, group] = useState(false)
  const [find, search] = useState(0)
  const [code, showCode] = useState(
    !!draft ||
      !!line ||
      file.kind === 'code' ||
      (!!source && ('paged' in source || /\.(txt|log)$/i.test(path))),
  )
  const here = useRef(true)
  const busy = useRef(false)
  useEffect(
    () => () => {
      here.current = false
    },
    [],
  )
  useEffect(() => {
    if (line) showCode(true)
  }, [line])
  const modes = source && file.kind !== 'code' && (
    <Choices
      label={t('terminals.view')}
      chosen={code}
      choose={showCode}
      items={[
        { id: true, icon: CodeXml, tip: t('preview.source') },
        { id: false, icon: Eye, tip: t('preview.rendered'), disabled: edit },
      ]}
    />
  )
  if (!source || !code) {
    const shown = gallery
      ? { ...file, path: folderOf(path), kind: 'pictures' as const, external: false }
      : file
    const actions = (
      <>
        {modes}
        {file.kind === 'picture' && (
          <Tool
            icon={gallery ? Image : Images}
            label={gallery ? name : t('preview.gallery')}
            act={() => group(!gallery)}
          />
        )}
      </>
    )
    return (
      <Viewer
        key={shown.path}
        ctx={ctx}
        x={shown}
        sessions={listeners(ctx.terminals.list, id)}
        others={others}
        actions={actions}
      />
    )
  }
  const small = 'text' in source ? source : undefined
  function change(doc: Document, separator: string) {
    const group = drafts.get(id) ?? new Map<string, Draft>()
    const first = !group.has(path)
    group.set(path, { file, doc, separator })
    drafts.set(id, group)
    if (first) changed()
  }
  function forget() {
    const group = drafts.get(id)
    group?.delete(path)
    if (!group?.size) drafts.delete(id)
    changed()
  }
  async function save() {
    const current = drafts.get(id)?.get(path)
    if (!small || !current || busy.current) return
    busy.current = true
    wait(true)
    fail(undefined)
    try {
      const text = current.doc.sliceString(0, current.doc.length, current.separator)
      const version = await files.save(id, path, small.revision, text)
      const next = {
        ...file,
        size: version.size,
        stamp: version.stamp,
        source: { revision: version.revision, text },
      }
      const latest = drafts.get(id)?.get(path)
      if (latest === current) forget()
      else if (latest) latest.file = next
      if (here.current) {
        saved(next)
        editing(!!drafts.get(id)?.has(path))
      }
    } catch (error) {
      if (here.current) fail(toText(error))
      else ctx.fail(error)
    } finally {
      busy.current = false
      wait(false)
    }
  }
  function reset() {
    if (saving) return
    if (drafts.get(id)?.has(path)) confirm(true)
    else reload()
  }
  const size =
    file.size < 1000
      ? fmt.number(file.size) + ' B'
      : file.size < 1e6
        ? fmt.kilobytes(file.size)
        : fmt.bytes(file.size)
  const about = path + ' · ' + size
  return (
    <section className="pvView fileReader" aria-label={path}>
      <Toolbar
        icon={FileCode}
        title={name}
        about={about}
        others={others}
        actions={modes}
        reload={reset}
        folder={() => void preview.show(id, path, 'folder', locale).catch(ctx.fail)}
        program={
          file.external
            ? () => void preview.show(id, path, 'program', locale).catch(ctx.fail)
            : undefined
        }
      />
      {small && (
        <div className="fileEdit">
          <Tool
            icon={Search}
            label={t('preview.findInFile') + ' · ' + keyName('F')}
            act={() => search(find + 1)}
          />
          <button
            className="iconBtn"
            data-tip={t('preview.wrap')}
            aria-label={t('preview.wrap')}
            aria-pressed={wrap}
            onClick={() => wrapLines(!wrap)}
          >
            <WrapText />
          </button>
          <small className="cut" role="status">
            {draft ? t('preview.unsaved') : demo ? t('preview.demoEdits') : ''}
          </small>
          {edit ? (
            <>
              <button
                className="btn small ghost"
                disabled={saving}
                onClick={() => (draft ? reset() : editing(false))}
              >
                {t('common.cancel')}
              </button>
              <button
                className="btn small primary"
                disabled={!draft || saving}
                onClick={() => void save()}
                data-tip={keyName('S')}
              >
                <Save />
                {t('common.save')}
              </button>
            </>
          ) : (
            <button className="btn small" onClick={() => editing(true)}>
              <Pencil />
              {t('preview.edit')}
            </button>
          )}
        </div>
      )}
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      {small ? (
        <Editor
          path={path}
          text={small.text}
          draft={draft?.doc}
          edit={edit && !saving}
          wrap={wrap}
          line={line}
          find={find}
          change={change}
          save={() => void save()}
        />
      ) : (
        <Large key={line} id={id} file={file} line={line} />
      )}
      {discard && (
        <Confirm
          title={t('preview.unsaved')}
          action={t('preview.dropEdits')}
          forGood
          close={() => confirm(false)}
          run={async () => {
            forget()
            reload()
            return true
          }}
        >
          <p>{t('preview.discard', { name })}</p>
        </Confirm>
      )}
    </section>
  )
}
