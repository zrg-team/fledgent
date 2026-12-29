import { finished } from '@fledgent/contracts'
import { ArrowRight, FilePlus2, FileText, FolderPlus, Settings2, Zap } from 'lucide-react'
import { TestProgress } from '../../components/TestProgress'
import { useI18n } from '../../i18n/I18nProvider'
import { running, untested } from '../../lib/evaluation'
import { Schedule } from '../documents/Schedule'
import { canPick, useAdd } from '../documents/useAdd'
import { AutoCheck } from '../grow/AutoCheck'
import type { SectionProps } from './GrowCard'
import { Section } from './Section'
import { DraftRow, SkillRows } from './SkillRows'

/** The documents of the agent: add them, and make skills of them by hand or on every change. */
export function DocumentSection({ ctx, list, expanded, open, toggle, port, lineage }: SectionProps) {
  const { t, fmt } = useI18n()
  const { a, go, send, working, doing } = ctx
  const { pick, failed } = useAdd(ctx)
  const d = a.documents
  const some = !!d?.sources.length,
    auto = !!a.grow?.documents,
    run = running(a, 'documents'),
    fresh = untested(a).length
  const files = Object.keys(d?.files ?? {}).length
  const show = () => go('documents')
  const state =
    run && run.items.length
      ? t('map.testing', { done: finished(run).length, total: run.items.length })
      : [
          list.length && t('map.skillCount', { count: list.length }),
          fresh && t('review.toTest', { count: fresh }),
        ]
          .filter(Boolean)
          .join(' · ') || t(some ? 'grown.taughtNothing' : 'map.documentsEmpty')
  const add = (
    <>
      <span className="nodeActions">
        <button
          className="btn small"
          disabled={working}
          onClick={() => (canPick ? pick('files') : show())}
        >
          <FilePlus2 />
          {t('documents.addFiles')}
        </button>
        <button
          className="btn small"
          disabled={working}
          onClick={() => (canPick ? pick('folder') : show())}
        >
          <FolderPlus />
          {t('documents.addFolder')}
        </button>
      </span>
      {failed && <small>{t('documents.pickerFailed')}</small>}
    </>
  )
  return (
    <Section
      icon={FileText}
      title={t('grown.documents')}
      count={<span title={t('documents.files', { count: files })}>{fmt.number(files)}</span>}
      auto={auto}
      state={state}
      asks={!auto && !run && !!fresh}
      open={open}
      toggle={toggle}
      port={port('docs', list.length ? 'agent' : 'agent~')}
    >
      <SkillRows ctx={ctx} list={list} expanded={expanded} port={port} lineage={lineage} />
      {a.trial?.mode === 'resource' && <DraftRow ctx={ctx} port={port} />}
      <small>
        {!some
          ? t('map.documentsEmpty')
          : d.at
            ? t('documents.lastRead', { time: fmt.time(d.at) })
            : t('documents.neverRead')}
      </small>
      {!auto && run && <TestProgress run={run} />}
      {!auto && (run || !!fresh) && (
        <button className="nodeLine isAsking" onClick={show}>
          {run ? t('review.open') : t('review.toTest', { count: fresh })}
          <ArrowRight />
        </button>
      )}
      {/* Without a source there is nothing to watch, so adding one comes first. */}
      {!some && add}
      <AutoCheck
        ctx={ctx}
        from="documents"
        manual={
          some && (
            <>
              <span className="nodeActions">
                <button
                  className={'btn small ' + (fresh ? '' : 'primary')}
                  disabled={working}
                  onClick={() => send({ op: 'readDocuments' })}
                >
                  <Zap />
                  {t(doing === 'readDocuments' ? 'documents.reading' : 'documents.readNow')}
                </button>
              </span>
              {add}
            </>
          )
        }
      />
      {some && (
        <span className="nodePlan">
          {auto ? (
            <button className="btn small" onClick={show}>
              <Settings2 />
              {t('documents.manage')}
            </button>
          ) : (
            <>
              <label>
                {t('documents.schedule')}
                <Schedule ctx={ctx} />
              </label>
              <button
                className="iconBtn line small"
                data-tip={t('documents.manage')}
                aria-label={t('documents.manage')}
                onClick={show}
              >
                <Settings2 />
              </button>
            </>
          )}
        </span>
      )}
    </Section>
  )
}
