import type { Nearby } from '@fledgent/contracts'
import {
  ArrowUpRight,
  CalendarClock,
  FilePlus2,
  Files,
  FileText,
  FolderOpen,
  FolderPlus,
  GraduationCap,
  Plus,
  RefreshCw,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { nearby } from '../../services/api'
import { Schedule } from '../documents/Schedule'
import { canPick, useAdd } from '../documents/useAdd'
import { nameOf } from '../grown/ways'
import type { Shared } from './Board'
import { endsOf } from './shown'
import { inLine, sayMade } from './model'
import { Item, Line, Quick, Remove, Rest, Row } from './parts'
import { Taught } from './Sources'

/** Files and folders that the project learns from. They are added, read again and removed right here. */
export function Documents({ ctx, whole: { skills }, folds, port, reveal }: Shared) {
  const { t, fmt } = useI18n()
  const { a, go, send } = ctx
  const learned = skills.filter((x) => x.file),
    read = Object.keys(a.documents?.files ?? {}),
    all = [...new Set([...learned.map((x) => x.file!), ...read])],
    sources = a.documents?.sources ?? []
  const isOpen = folds.isOpen('documents'),
    adding = !all.length || folds.isOpen('in-add'),
    reading = ctx.doing === 'readDocuments'
  const own = (file: string) => learned.filter((x) => x.file === file)
  const out = (list: typeof skills) => endsOf(list, skills, folds)
  /** The file itself, or the folder that it was found in. */
  const sourceOf = (file: string) =>
    sources.find((s) => s.path === '.' || file === s.path || file.startsWith(s.path + '/'))
  return (
    <div
      className="node"
      data-move="documents"
      {...(!(isOpen && learned.length) &&
        port('documents', learned.length ? out(learned).join(' ') : 'skills~'))}
    >
      <Row id="documents" folds={folds} label={t('grown.documents')} name="whFace">
        <Line
          icon={<Files className="onlyWide" />}
          name={t('grown.documents')}
          tag={
            a.grow?.documents && (
              <i className="autoTag" data-tip={t('overview.on_documents')}>
                {t('grow.tag')}
              </i>
            )
          }
          count={fmt.number(all.length)}
          quick={
            <Quick
              icon={Plus}
              name={t('way.add')}
              tip={t('grown.addDocuments')}
              busy={reading}
              disabled={ctx.working}
              act={() => folds.show(['documents', 'in-add'])}
            />
          }
        >
          {!isOpen && (
            <small className="cut">{inLine(all.map(nameOf), 2) || t('grown.addDocuments')}</small>
          )}
          <Taught made={sayMade(learned.filter((x) => x.has).length, 0, t)} />
        </Line>
      </Row>
      {isOpen && (
        <div className="nodeBody whBody">
          {!all.length && <small>{t('overview.documentsHint')}</small>}
          {adding && (
            <AddDocuments ctx={ctx} done={() => folds.isOpen('in-add') && folds.toggle('in-add')} />
          )}
          <div className="nodeLines">
            {all.map((file) => {
              const list = own(file),
                source = sourceOf(file)
              return (
                <Item
                  key={file}
                  id={'file-' + file}
                  folds={folds}
                  icon={<FileText />}
                  name={nameOf(file)}
                  title={file}
                  end={list.length ? t('map.skillCount', { count: list.length }) : t('overview.noSkill')}
                  port={list.length ? port('file-' + file, out(list).join(' ')) : undefined}
                >
                  <small className="whPath">
                    {file}
                    {!source && ' · ' + t('overview.notRead')}
                  </small>
                  {list.map((x) => (
                    <button
                      key={x.key}
                      type="button"
                      className="nodeLine"
                      onClick={() => reveal(['in-skill-' + x.key], 'skill-' + x.key)}
                    >
                      <GraduationCap />
                      <span className="cut">{x.name}</span>
                    </button>
                  ))}
                  {source && (
                    <div className="whActs">
                      <Remove
                        name={
                          source.path === file
                            ? t('common.remove')
                            : t('documents.removeSource', { path: source.path + '/' })
                        }
                        act={() => send({ op: 'documents', remove: source.path })}
                      />
                    </div>
                  )}
                </Item>
              )
            })}
            {!a.grow?.documents && sources.length > 0 && (
              <label className="nodeLine whOnOff">
                <CalendarClock />
                <span className="cut">{t('overview.readAgain')}</span>
                <Schedule ctx={ctx} />
              </label>
            )}
          </div>
          {!a.grow?.documents && sources.length > 0 && (
            <div className="whActs">
              <Quick
                icon={RefreshCw}
                name={t('overview.readNow')}
                tip={t('documents.scheduleHint')}
                busy={reading}
                disabled={ctx.working}
                act={() => send({ op: 'readDocuments' })}
              />
            </div>
          )}
          {all.length > 0 && (
            <Rest
              id="documents"
              folds={folds}
              page={t('app.page_documents')}
              go={() => go('documents')}
            />
          )}
        </div>
      )}
    </div>
  )
}

/** What was found in the project, several at once, and the window of the system for everything else. */
function AddDocuments({ ctx, done }: { ctx: Ctx; done: () => void }) {
  const { t } = useI18n()
  const { a, working } = ctx
  const { add, pick, failed } = useAdd(ctx)
  const [found, find] = useState<Nearby[]>([]),
    [chosen, choose] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    let stopped = false
    nearby(a.id).then((list) => !stopped && find(list), ctx.fail)
    return () => {
      stopped = true
    }
  }, [a.id])
  const known = new Set(a.documents?.sources.map((s) => s.path)),
    list = found.filter((f) => !known.has(f.path)),
    wanted = list.map((f) => f.path).filter((x) => chosen.has(x))
  function turn(x: string) {
    const next = new Set(chosen)
    if (!next.delete(x)) next.add(x)
    choose(next)
  }
  const choosing = async (kind: 'files' | 'folder') => {
    if (await pick(kind)) done()
  }
  async function send() {
    if (!(await add(wanted))) return false
    done()
    return true
  }
  return (
    <div className="whAdd">
      {list.map((f) => (
        <label key={f.path} className="nodeLine whTick">
          <input type="checkbox" checked={chosen.has(f.path)} onChange={() => turn(f.path)} />
          {f.files ? <FolderOpen /> : <FileText />}
          <span className="cut">{f.path + (f.files ? '/' : '')}</span>
          {!!f.files && <em>{t('way.filesIn', { count: f.files })}</em>}
        </label>
      ))}
      <div className="whActs">
        {wanted.length > 0 && (
          <Quick
            icon={Plus}
            as="main"
            name={t('overview.addCount', { count: wanted.length })}
            disabled={working}
            act={send}
          />
        )}
        {canPick ? (
          <>
            <Quick
              icon={FilePlus2}
              name={t('overview.chooseFiles')}
              disabled={working}
              act={() => void choosing('files')}
            />
            <Quick
              icon={FolderPlus}
              name={t('overview.chooseFolder')}
              disabled={working}
              act={() => void choosing('folder')}
            />
          </>
        ) : (
          // A browser cannot say where a file is, so its place is written on this page.
          <Quick
            icon={ArrowUpRight}
            name={t('overview.openPage', { page: t('app.page_documents') })}
            act={() => ctx.go('documents')}
          />
        )}
      </div>
      {failed && <small data-asks>{t('overview.noWindow')}</small>}
    </div>
  )
}
