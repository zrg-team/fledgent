import {
  callsPerTest,
  clients,
  maxTests,
  type Client,
  type InstalledSkill,
  type Kit,
} from '@fledgent/contracts'
import { FlaskConical } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Choices } from '../../components/Choices'
import { ClientLogo } from '../../components/ClientLogo'
import { Modal } from '../../components/Modal'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { demo } from '../../services/api'
import { TestGroup, TestRow } from './TestGroup'

/**
 * Chooses the skills for a test, those without one first. It says what the test costs before it
 * starts, because it uses the plan of the user.
 */
export function TestSkills({
  ctx,
  kit,
  ids,
  close,
}: {
  ctx: Ctx
  kit: Kit
  ids: string[]
  close: () => void
}) {
  const { t } = useI18n()
  const { a, send, working } = ctx
  const ready = clients.filter((c) => demo || a.available?.[c])
  const [client, choose] = useState<Client | undefined>(ready.includes(a.client) ? a.client : ready[0])
  const all = ids.flatMap((id) => kit.skills.find((s) => s.id === id) ?? []),
    untested = all.filter((s) => !s.test),
    // The oldest result is the first one worth repeating.
    tested = all.filter((s) => s.test).sort((x, y) => x.test!.at - y.test!.at)
  const [only] = all.length === 1 ? all : []
  const [chosen, pick] = useState(
    () => new Set((only ? [only] : untested).slice(0, maxTests).map((s) => s.id)),
  )
  function set(list: InstalledSkill[], on: boolean) {
    const next = new Set(chosen)
    for (const { id } of list)
      if (!on) next.delete(id)
      else if (next.size < maxTests) next.add(id)
    pick(next)
  }
  const group = { a, chosen, set }
  return (
    <Modal title={t('skills.testHead', { count: all.length })} name="wideDialog" close={close}>
      <p>{t('skills.testBody', { tasks: 3 })}</p>
      {client ? (
        <div className="formPart">
          <span className="formName">{t('skills.testClient')}</span>
          <Choices
            label={t('skills.testClient')}
            chosen={client}
            choose={choose}
            items={ready.map((c) => ({ id: c, name: <ClientLogo c={c} /> }))}
          />
        </div>
      ) : (
        <Notice kind="warn">{t('skills.testNoClient')}</Notice>
      )}
      {only ? (
        <div className="rowList">
          <TestRow a={a} s={only} />
        </div>
      ) : (
        <>
          <TestGroup {...group} title={t('skills.testFresh')} list={untested} open />
          <TestGroup {...group} title={t('skills.testDone')} list={tested} open={!untested.length} />
        </>
      )}
      <div className="formEnd">
        <small>
          <b>{t('skills.testCalls', { count: chosen.size * callsPerTest })}</b>
          <br />
          {client && t('skills.testCallsNote', { client: names[client] })}
          {all.length > maxTests && ' ' + t('skills.testLimit', { max: maxTests })}
        </small>
        <button className="btn ghost" onClick={close}>
          {t('common.cancel')}
        </button>
        <button
          className="btn primary"
          disabled={!client || !chosen.size || working}
          onClick={() => {
            void send({ op: 'testSkills', client: client!, ids: [...chosen] })
            close()
          }}
        >
          <FlaskConical />
          {only || !chosen.size ? t('skills.testStart') : t('skills.testMany', { count: chosen.size })}
        </button>
      </div>
    </Modal>
  )
}
