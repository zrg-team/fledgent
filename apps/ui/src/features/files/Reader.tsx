import type { ProjectFile } from '@fledgent/contracts'
import { ChevronRight, CodeXml, Ellipsis, Eye, FileCode, Image, Images } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Choices } from '../../components/Choices'
import { Confirm } from '../../components/Confirm'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { keyName, mac } from '../../lib/keys'
import { part } from '../../lib/part'
import { preview } from '../../services/api'
import { fileOf, folderOf, listeners } from '../preview/model'
import { Tool, Toolbar, type Others } from '../preview/Toolbar'
import { Viewer } from '../preview/Viewer'
import type { EditorActions } from './Editor'
import type { Edits } from './edits'
import { Large } from './Large'

const Editor = part(() => import('./Editor').then((m) => m.Editor))

type Props = {
  ctx: Ctx
  file: ProjectFile
  line?: number
  previewHash?: string
  others: Others
  edits: Edits
  save: (all?: boolean) => void
  reveal: (folder: string) => void
  reload: () => void
}

export function Reader({ ctx, file, line, previewHash, others, edits, save, reveal, reload }: Props) {
  const { t, fmt, locale } = useI18n()
  const id = ctx.a.id
  const { path, source } = file
  const name = fileOf(path)
  const draft = edits.get(path)
  const editor = useRef<EditorActions>(null)
  const more = useRef<HTMLButtonElement>(null)
  const [menu, showMenu] = useState(false)
  const [discard, confirm] = useState(false)
  const [wrap, wrapLines] = useState(false)
  const [gallery, group] = useState(false)
  const [code, showCode] = useState(
    !!draft ||
      !!line ||
      file.kind === 'code' ||
      (file.kind === 'text' && previewHash === undefined) ||
      file.kind === 'page' ||
      (!!source && 'paged' in source),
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
        { id: false, icon: Eye, tip: t('preview.rendered'), disabled: !!draft },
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
        previewHash={previewHash}
        sessions={listeners(ctx.terminals.list, id)}
        others={others}
        actions={actions}
      />
    )
  }
  const small = 'text' in source ? source : undefined
  function reset() {
    if (edits.get(path)?.saving) return
    if (edits.get(path)) confirm(true)
    else reload()
  }
  const size =
    file.size < 1000
      ? fmt.number(file.size) + ' B'
      : file.size < 1e6
        ? fmt.kilobytes(file.size)
        : fmt.bytes(file.size)
  const about = path + ' · ' + size
  const folders = path.split('/').slice(0, -1)
  const toggleWrap = () => wrapLines((on) => !on)
  const commands = [
    [t('common.save'), keyName('S'), () => save(), !draft],
    [t('preview.saveAll'), mac ? '⌥ ⌘ S' : 'Ctrl K  S', () => save(true), !edits.size],
    [t('preview.findInFile'), keyName('F'), () => editor.current?.find()],
    [t('preview.replace'), mac ? '⌥ ⌘ F' : keyName('H'), () => editor.current?.replace()],
    [t('preview.goToLine'), mac ? '⌃ G' : keyName('G'), () => editor.current?.go()],
    [t('preview.wrap'), mac ? '⌥ Z' : 'Alt Z', toggleWrap, false, wrap],
  ] as const
  return (
    <section className="pvView fileReader" aria-label={path}>
      <Toolbar
        icon={FileCode}
        title={name}
        status={
          draft && (
            <span
              className="fileDirty"
              role="status"
              aria-label={t('preview.unsaved')}
              data-tip={t('preview.unsaved') + ' · ' + keyName('S')}
            >
              ●
            </span>
          )
        }
        about={about}
        trail={
          <>
            {folders.length > 3 && <span>…</span>}
            {folders.slice(-3).map((folder, i, last) => {
              const target = folders.slice(0, folders.length - last.length + i + 1).join('/')
              return (
                <span className="fileCrumb" key={target}>
                  {i > 0 && <ChevronRight />}
                  <button data-tip={target} onClick={() => reveal(target)}>
                    <span className="cut">{folder}</span>
                  </button>
                </span>
              )
            })}
            <span className="fileSize">{size}</span>
          </>
        }
        others={others}
        actions={
          <>
            {modes}
            {small && (
              <button
                ref={more}
                className="iconBtn"
                aria-haspopup="menu"
                aria-expanded={menu}
                aria-label={t('preview.editorActions')}
                data-tip={t('preview.editorActions')}
                onClick={() => showMenu(!menu)}
              >
                <Ellipsis />
              </button>
            )}
            {menu && (
              <Popover
                at={more}
                close={() => showMenu(false)}
                align="right"
                role="menu"
                name="fileCommands"
                label={t('preview.editorActions')}
              >
                {commands.map(([name, shortcut, run, disabled, checked]) => (
                  <button
                    key={name}
                    role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                    aria-checked={checked}
                    disabled={disabled}
                    onClick={() => {
                      showMenu(false)
                      editor.current?.focus()
                      run()
                    }}
                  >
                    <span>{name}</span>
                    <kbd>{shortcut}</kbd>
                  </button>
                ))}
              </Popover>
            )}
          </>
        }
        reload={reset}
        folder={() => void preview.show(id, path, 'folder', locale).catch(ctx.fail)}
        program={
          file.external
            ? () => void preview.show(id, path, 'program', locale).catch(ctx.fail)
            : undefined
        }
      />
      {small ? (
        <Editor
          ref={editor}
          path={path}
          text={small.text}
          draft={draft}
          wrap={wrap}
          line={line}
          toggleWrap={toggleWrap}
          change={(before, doc, separator) => edits.change(file, before, doc, separator)}
          saveAll={() => save(true)}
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
            edits.discard(path)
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
