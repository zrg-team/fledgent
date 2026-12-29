import {
  ChevronRight,
  FileText,
  ListChecks,
  MessagesSquare,
  Plus,
  SquareTerminal,
  Undo2,
} from 'lucide-react'
import { useCallback, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Chip } from '../../components/Chip'
import { Confirm } from '../../components/Confirm'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { OpenRow } from '../../components/details/OpenRow'
import { Gain } from '../../components/Gain'
import { Origin } from '../../components/Origin'
import { Fact, PageBar } from '../../components/PageBar'
import { ToolButton } from '../../components/shelf/ToolRow'
import { Prompt } from '../../components/Prompt'
import { useI18n } from '../../i18n/I18nProvider'
import { learnsAlone } from '../../lib/evaluation'
import { kitOf } from '../../lib/kit'
import { useWanted } from '../../lib/wanted'
import { AutoTag } from '../grow/AutoTag'
import { grownOf, originOf } from '../grown/model'
import { SkillDetails } from '../grown/SkillDetails'
import { TestSkills } from '../skills/TestSkills'
import { CommandDetails } from './CommandDetails'
import { allCommands, stateOf } from './commands'
import { RuleDetails } from './RuleDetails'

type Open = { pane: 'skill' | 'rule' | 'command'; key: string }

/** Everything that the agent has learned and gives to each new session. */
export function Library({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a, go, send } = ctx,
    { rules } = a.policy
  const skills = grownOf(a, t),
    commands = allCommands(a),
    used = commands.filter((c) => stateOf(a, c) !== 'outside').length
  const [opened, open] = useState<Open>(),
    [undoing, undo] = useState(false),
    [testing, test] = useState<string[]>()
  const close = useCallback(() => open(undefined), [])
  useWanted('rule', (key) => open({ pane: 'rule', key }))
  useWanted('command', (key) => open({ pane: 'command', key }))
  const has = (pane: Open['pane'], key: string) => opened?.pane === pane && opened.key === key
  // What is open can be gone after a change.
  const skill = skills.find((g) => has('skill', g.s.name)),
    rule = rules.find((n) => has('rule', n.id)),
    command = commands.find((c) => has('command', c.id))
  return (
    <>
      <PageBar
        facts={
          <>
            <Fact>{t('common.profileVersion', { rev: a.rev })}</Fact>
            <Fact>{t('map.skillCount', { count: skills.length })}</Fact>
            <Fact>{t('grown.rules', { count: rules.length })}</Fact>
            <Fact>{t('library.commandCount', { count: used })}</Fact>
          </>
        }
      >
        <ToolButton
          icon={Undo2}
          name={t('library.undo')}
          disabled={!a.canUndo}
          onClick={() => undo(true)}
        />
        {!learnsAlone(a) && (
          <ToolButton icon={Plus} name={t('common.createSkill')} onClick={() => go('studio')} />
        )}
      </PageBar>
      <div className="learned">
        <section>
          <h2 className="part">{t('grown.skillsTitle')}</h2>
          {skills.length ? (
            <ul className="rowList">
              {skills.map((g) => {
                const score = g.scores.at(-1)
                return (
                  <OpenRow
                    key={g.s.name}
                    icon={g.fromDocument ? FileText : MessagesSquare}
                    name={g.label}
                    about={
                      originOf(g, t) +
                      ' · ' +
                      (g.used ? t('grown.usedTimes', { count: g.used }) : t('grown.notUsed'))
                    }
                    chosen={g === skill}
                    open={() => open({ pane: 'skill', key: g.s.name })}
                  >
                    <AutoTag of={g.s} />
                    {score && (
                      <Chip tone={score.after > score.before ? 'good' : undefined}>
                        <Gain from={score.before} to={score.after} />
                      </Chip>
                    )}
                    <ChevronRight />
                  </OpenRow>
                )
              })}
            </ul>
          ) : (
            <p>{t('library.noSkills')}</p>
          )}
        </section>
        <section>
          <div className="between">
            <h2 className="part">{t('grown.conventions')}</h2>
            {!!a.pending.length && (
              <button className="stat" data-tone="ask" onClick={() => go('inbox')}>
                {t('grown.toReview', { count: a.pending.length })}
                <ChevronRight />
              </button>
            )}
          </div>
          {rules.length ? (
            <ul className="rowList">
              {rules.map((n) => (
                <OpenRow
                  key={n.id}
                  icon={ListChecks}
                  name={n.text}
                  about={<Origin n={n} />}
                  chosen={n === rule}
                  open={() => open({ pane: 'rule', key: n.id })}
                >
                  <AutoTag of={n} />
                  <ChevronRight />
                </OpenRow>
              ))}
            </ul>
          ) : (
            <p>{t('library.noRules')}</p>
          )}
        </section>
        <section>
          <h2 className="part">{t('library.commands')}</h2>
          {!!commands.length && (
            <ul className="rowList">
              {commands.map((c) => {
                const state = stateOf(a, c)
                return (
                  <OpenRow
                    key={c.id}
                    icon={SquareTerminal}
                    name={<code className="plainCode">{c.command}</code>}
                    about={t('map.passFail', { passes: c.passes, fails: c.fails })}
                    chosen={c === command}
                    open={() => open({ pane: 'command', key: c.id })}
                  >
                    <Chip tone={state === 'outside' ? undefined : 'good'}>{t(`library.${state}`)}</Chip>
                    <ChevronRight />
                  </OpenRow>
                )
              })}
            </ul>
          )}
          <small>{t('library.commandsHint')}</small>
        </section>
        <Prompt ctx={ctx} />
      </div>
      {skill ? (
        <DetailsPanel of={skill.s.name} name="hasParts" close={close}>
          <SkillDetails ctx={ctx} g={skill} test={test} />
        </DetailsPanel>
      ) : rule ? (
        <DetailsPanel of={rule.id} close={close}>
          <RuleDetails ctx={ctx} n={rule} />
        </DetailsPanel>
      ) : (
        command && (
          <DetailsPanel of={command.id} close={close}>
            <CommandDetails ctx={ctx} c={command} />
          </DetailsPanel>
        )
      )}
      {testing && <TestSkills ctx={ctx} kit={kitOf(a)} ids={testing} close={() => test(undefined)} />}
      {undoing && (
        <Confirm
          title={t('library.restoreTitle')}
          action={t('library.restore')}
          icon={Undo2}
          problem={ctx.error}
          run={() => send({ op: 'rollback' })}
          close={() => undo(false)}
        >
          <p>{t('library.restoreBody')}</p>
        </Confirm>
      )}
    </>
  )
}
