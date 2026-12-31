import type { Client, InstalledSkill, Kit } from '@fledgent/contracts'
import { FlaskConical, FolderOpen, Trash2 } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { ClientLogo } from '../../components/ClientLogo'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Facts } from '../../components/details/Facts'
import { Standing } from '../../components/details/Standing'
import { Grade } from '../../components/Grade'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { adviceText } from '../../lib/kit'
import { skillWays, usesSkill } from '../../lib/ways'
import { AddToMember } from '../team/AddToMember'
import { Checks } from './Checks'
import { worthOf } from './Mine'

/** Everything about one installed skill, and what can be done with it. */
export function SkillPanel({
  ctx,
  s,
  kit,
  close,
  remove,
  test,
}: {
  ctx: Ctx
  s: InstalledSkill
  kit: Kit
  close: () => void
  remove: () => void
  test: () => void
}) {
  const { t, fmt } = useI18n()
  const use = kit.at ? s.use : undefined
  const usedBy = Object.entries(use?.clients ?? {}) as [Client, number][]
  const { word, tone } = worthOf(s)
  return (
    <DetailsPanel of={s.id} close={close}>
      <DetailsTitle
        mark={<Grade grade={s.grade} score={s.score} />}
        kind={
          t(`skills.scope_${s.scope}`) +
          (s.origin
            ? ' · ' +
              (s.origin.registry === 'fledgent'
                ? t('apps.skillOwn')
                : t('skills.from', { registry: s.origin.registry }))
            : '')
        }
      >
        {s.name}
      </DetailsTitle>
      <p>{s.description}</p>
      <Standing tone={tone} word={t(word)}>
        {adviceText(t, s, kit.days)}
      </Standing>
      <div className="detailsActs">
        <button className="btn" disabled={ctx.working} onClick={test}>
          <FlaskConical />
          {t('skills.testRun')}
        </button>
        <button className="btn" onClick={remove}>
          <Trash2 />
          {t('skills.removeOne')}
        </button>
      </div>
      <AddToMember ctx={ctx} kind="skills" name={s.name} />
      {s.scope !== 'learned' && (
        <label className="keepLine">
          <span>
            <b>{t('demand.useHere')}</b>
            <small>{t('skills.useNote')}</small>
          </span>
          <Toggle
            on={usesSkill(ctx.a, s)}
            label={t('demand.useHere')}
            disabled={ctx.working}
            flip={() => void ctx.send({ op: 'skillUse', skills: [s.name], used: !usesSkill(ctx.a, s) })}
          />
        </label>
      )}
      <label className="keepLine">
        <span>
          <b>{t('skills.keep')}</b>
          <small>{t('skills.keepNote')}</small>
        </span>
        <Toggle
          on={s.kept}
          label={t('skills.keep')}
          flip={() => void ctx.send({ op: 'keepSkill', skill: s.id, keep: !s.kept })}
        />
      </label>
      <Facts
        rows={[
          [t('skills.colUse'), use && fmt.number(use.here)],
          [t('skills.colAll'), use && fmt.number(use.all)],
          [t('skills.usedBy'), usedBy.map(([c, n]) => `${names[c]} ×${fmt.number(n)}`).join(' · ')],
          [t('skills.colLast'), use && (use.last ? fmt.time(use.last) : t('skills.never'))],
          [
            t('demand.colWay'),
            usesSkill(ctx.a, s) ? (
              <span className="col" key="way">
                {s.clients.map((c) => {
                  const way = skillWays(ctx.a, kit, c).get(s.id)
                  return (
                    way && (
                      <span key={c}>
                        {names[c]}: {t(`demand.way_${way}`, { client: names[c] })}
                      </span>
                    )
                  )
                })}
              </span>
            ) : (
              t('demand.way_off')
            ),
          ],
          [t('skills.everySession'), t('skills.costValue', { count: s.tokens })],
          [t('skills.readCost'), t('skills.costValue', { count: s.body })],
          [
            t('skills.fileList'),
            t('skills.filesCount', { count: s.files }) +
              ' · ' +
              t('skills.scriptsCount', { count: s.scripts }),
          ],
          [t('skills.startedBy'), s.manual && t('skills.manual')],
        ]}
      />
      <section>
        <h3>{t('skills.testName')}</h3>
        {s.test ? (
          <>
            <p>
              {t('skills.testResult', {
                without: fmt.percent(s.test.without),
                with: fmt.percent(s.test.with),
              })}
            </p>
            {s.test.without === 1 && s.test.with === 1 && <small>{t('skills.testEasy')}</small>}
            {s.test.trigger !== undefined && (
              <small>{t('skills.testPicked', { percent: fmt.percent(s.test.trigger) })}</small>
            )}
            <small>
              {s.test.client
                ? t('skills.testAt', { client: names[s.test.client], time: fmt.time(s.test.at) })
                : fmt.time(s.test.at)}
            </small>
          </>
        ) : (
          <small>{t('skills.testNever')}</small>
        )}
      </section>
      <section>
        <h3>{t('skills.checksTitle')}</h3>
        <Checks checks={s.checks} />
      </section>
      <section>
        <h3>{t('skills.placesTitle')}</h3>
        {!!s.places.length && (
          <ul className="rowList">
            {s.places.map((p) => (
              <li className="row" key={p}>
                <FolderOpen />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        )}
        {s.linked && <small>{t('skills.linked')}</small>}
        <div className="clientsLine">
          {s.clients.map((c) => (
            <span key={c}>
              <ClientLogo c={c} />
            </span>
          ))}
        </div>
      </section>
    </DetailsPanel>
  )
}
