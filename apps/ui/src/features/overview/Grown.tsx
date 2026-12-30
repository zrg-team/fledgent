import { translateText } from '@fledgent/i18n'
import { ArrowUpRight, Brain, Plus } from 'lucide-react'
import { memo } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { namesOf } from '../../lib/clients'
import { isNew } from '../memory/model'
import { askFor } from '../memory/store'
import { waitsIn } from '../memory/tidy/model'
import { wantTidy } from '../memory/tidy/useTidy'
import type { Shared } from './Board'
import { to } from './shown'
import { MemoryRows } from './Memories'
import { Quick, Row, Warn } from './parts'
import { Stars } from './pictures'
import { Skills, SkillsHead } from './Skills'

/** What has grown: every skill on its way, and what is remembered. */
export const Grown = memo(function Grown(shared: Shared) {
  const { t, fmt } = useI18n()
  const { ctx, whole, apart, folds, port } = shared,
    { memory, unread, waiting, tidy } = whole
  const { go } = ctx,
    { on } = shared.alone
  const lost = waiting.lost.length,
    fresh = memory?.list.filter(isNew).length ?? 0,
    asks = on.memories ? waitsIn(tidy).length : 0
  function shareThem() {
    askFor({ show: 'switches' })
    go('memory')
  }
  function decide() {
    go('memory')
    wantTidy()
  }
  const openGrown = t('overview.openPage', { page: t('app.page_grown') })
  return (
    <>
      <div className="node main" data-move="grown">
        <div className="nodeHead whHead">
          <SkillsHead {...shared} />
          {on.sessions && on.documents && (
            <i className="autoTag" data-tip={t('overview.goesAlone')}>
              {t('grow.tag')}
            </i>
          )}
          <button
            type="button"
            className="iconBtn small"
            aria-label={openGrown}
            data-tip={openGrown}
            onClick={() => go('grown')}
          >
            <ArrowUpRight />
          </button>
        </div>
        <Skills {...shared} />
      </div>
      <div
        className="node main"
        data-move="memory"
        {...port('memory', to('agent', memory?.list.length))}
      >
        <Row id="memory" folds={folds} label={t('app.page_memory')} name="whMemory">
          <Brain />
          <span>
            <b className="cut">{t('app.page_memory')}</b>
            {asks ? (
              <Warn
                text={t('overview.decide', { count: asks })}
                tip={t('overview.decideAbout')}
                act={decide}
              />
            ) : apart ? (
              <Warn
                text={t('overview.apart', { count: apart.count })}
                tip={t('overview.apartAbout', { clients: fmt.list(namesOf(apart.without)) })}
                act={shareThem}
              />
            ) : (
              <small className="cut" data-asks={lost > 0 || undefined}>
                {!memory
                  ? unread
                    ? translateText(unread, t)
                    : t('common.reading')
                  : lost
                    ? t('overview.toCheck', { count: lost })
                    : fresh
                      ? t('overview.week', { count: fresh })
                      : memory.list.length
                        ? t('overview.memoriesAbout')
                        : t('overview.noMemories')}
              </small>
            )}
          </span>
          {memory && memory.list.length > 0 && (
            <>
              <Stars memory={memory} />
              <em>{fmt.number(memory.list.length)}</em>
            </>
          )}
          <Quick
            icon={Plus}
            name={t('way.add')}
            tip={t('overview.tell')}
            act={() => folds.show(['memory', 'in-tell'])}
          />
        </Row>
        {folds.isOpen('memory') && <MemoryRows {...shared} />}
      </div>
    </>
  )
})
