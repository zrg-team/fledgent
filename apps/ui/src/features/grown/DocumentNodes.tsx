import type { Nearby } from '@fledgent/contracts'
import { ArrowUpRight, FileText, Files, FolderOpen, LoaderCircle, Plus } from 'lucide-react'
import { memo, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { LearnAlone } from './LearnAlone'
import type { Skill } from './growing'
import type { Open } from './model'
import { Parts } from './Parts'
import { Pips } from './Rail'
import { nameOf } from './ways'

/** Files that fit beside the skills. The others are one click away. */
const shown = 7

/** The files that have taught something, one row for each, with a wire to every skill from it. */
export const DocumentNodes = memo(function DocumentNodes({
  ctx,
  files,
  read,
  nearby,
  empty,
  port,
  open,
}: {
  ctx: Ctx
  files: [string, Skill[]][]
  /** How many files there are, also those that have taught nothing. */
  read: number
  /** What the project does not learn from yet. Without it nobody knows. */
  nearby?: Nearby[]
  /** There is no skill yet. */
  empty: boolean
  port: Port
  open: Open
}) {
  const { t, fmt } = useI18n()
  const { a, go } = ctx
  const d = a.documents,
    some = !!d?.sources.length,
    reading = ctx.doing === 'readDocuments',
    manage = () => go('documents')
  const more = files.length - shown
  const [first, rest] = more > 1 ? [files.slice(0, shown), files.slice(shown)] : [files, []]
  const silent = read - files.length
  return (
    <section className="node" data-move="documents">
      <button className="nodeHead" title={t('grown.manageDocuments')} onClick={manage}>
        <Files />
        <strong className="cut">{t('grown.documents')}</strong>
        {reading ? <em>{t('common.reading')}</em> : some && <em>{fmt.number(read)}</em>}
        <ArrowUpRight />
      </button>
      {first.map(([file, list]) => {
        const folder = file.slice(0, -nameOf(file).length - 1)
        return (
          <button
            key={file}
            className="nodeRow"
            title={file}
            {...port(
              'file-' + file,
              list.map((w) => 'skill-' + w.key + (w.state === 'same' ? '~' : '')).join(' '),
            )}
            onClick={() => open({ pane: 'document', key: file })}
          >
            <FileText />
            <span>
              <b className="cut">{nameOf(file)}</b>
              <Parts of={[folder, t('map.skillCount', { count: list.length })]} />
            </span>
            <Pips ways={list} />
          </button>
        )
      })}
      {!!rest.length && (
        <button className="nodeRow nodeSub" onClick={manage}>
          <Files />
          <span className="cut">{t('grown.moreFiles', { count: rest.length })}</span>
          <Pips ways={rest.flatMap(([, list]) => list)} />
        </button>
      )}
      {some && !!silent && (
        <button className="nodeRow nodeSub isQuiet" onClick={manage}>
          <span className="cut">{t('way.nothingFrom', { count: silent })}</span>
        </button>
      )}
      {some ? (
        <AddMore ctx={ctx} nearby={nearby} />
      ) : (
        <Found ctx={ctx} nearby={nearby} port={port} empty={empty} />
      )}
      {some && (
        <div className="nodeFoot">
          <LearnAlone ctx={ctx} from="documents" />
        </div>
      )}
    </section>
  )
})

/** Reads one more file or folder. */
function useAdd({ send, doing, working }: Ctx) {
  const [path, set] = useState('')
  return {
    /** The one that is read right now. */
    adding: doing === 'readDocuments' ? path : '',
    working,
    add(path: string) {
      set(path)
      void send({ op: 'readDocuments', add: [path] })
    },
  }
}

/** Each file or folder with guidance is one click away from its first skills. */
function Found({
  ctx,
  nearby: known,
  port,
  empty,
}: {
  ctx: Ctx
  nearby?: Nearby[]
  port: Port
  empty: boolean
}) {
  const { t } = useI18n()
  const { adding, working, add } = useAdd(ctx)
  const nearby = known ?? []
  return (
    <>
      {/* Until it is known, there is nothing to say. */}
      {known && (
        <small className="nodeNote">{t(nearby.length ? 'way.found' : 'map.documentsEmpty')}</small>
      )}
      {nearby.map((f) => (
        <button
          key={f.path}
          className="nodeRow canAdd"
          aria-label={t('documents.add') + ' · ' + f.path}
          disabled={working}
          {...port('found-' + f.path, empty ? 'skills~' : '')}
          onClick={() => add(f.path)}
        >
          {f.files ? <FolderOpen /> : <FileText />}
          <span>
            <b className="cut">{f.path + (f.files ? '/' : '')}</b>
            {!!f.files && <small className="cut">{t('way.filesIn', { count: f.files })}</small>}
          </span>
          <em>
            {adding === f.path ? <LoaderCircle className="turning" /> : <Plus />}
            <span className="onlyWide">{t('documents.add')}</span>
          </em>
        </button>
      ))}
      <button className="nodeRow nodeSub" onClick={() => ctx.go('documents')}>
        <span className="cut">{nearby.length ? t('way.others') + '…' : t('grown.addDocuments')}</span>
      </button>
    </>
  )
}

function AddMore({ ctx, nearby = [] }: { ctx: Ctx; nearby?: Nearby[] }) {
  const { t } = useI18n()
  const button = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false)
  const { adding, working, add } = useAdd(ctx)
  return (
    <>
      <button
        ref={button}
        className="nodeRow nodeSub"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={working}
        onClick={() => (nearby.length ? show(!open) : ctx.go('documents'))}
      >
        {adding ? <LoaderCircle className="turning" /> : <Plus />}
        <span className="cut">{t('grown.addDocuments')}</span>
      </button>
      {open && (
        <Popover at={button} close={() => show(false)} label={t('grown.addDocuments')} role="menu">
          <h3>{t('way.found')}</h3>
          {nearby.map((f) => (
            <button
              key={f.path}
              role="menuitem"
              onClick={() => {
                show(false)
                add(f.path)
              }}
            >
              {f.files ? <FolderOpen /> : <FileText />}
              <span>{f.path + (f.files ? '/' : '')}</span>
              {!!f.files && <em>{t('way.filesIn', { count: f.files })}</em>}
            </button>
          ))}
          <hr />
          <button role="menuitem" onClick={() => ctx.go('documents')}>
            <Files />
            <span>{t('way.others')}…</span>
          </button>
        </Popover>
      )}
    </>
  )
}
