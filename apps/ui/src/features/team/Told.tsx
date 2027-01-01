import { clientFacts, type Client, type TeamMember } from '@fledgent/contracts'
import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { ClientPicker } from '../../components/ClientPicker'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { clientsHere } from '../../lib/here'
import { demo, teamRequest } from '../../services/api'

// Split only at boundaries in the launch profile. Keeping every newline makes
// the combined preview text identical to the instructions sent by the app.
function sections(text: string) {
  const rows: string[] = []
  let pending = ''
  let closing = ''
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    if (!closing) {
      const tag = /^\[(Always|Team member|Project instructions|Project memory|Member memory)\]$/.exec(
        line.trimEnd(),
      )
      if (tag || /^(?:(?:Project|Member) skill |Teammates:|MCP (?:via Freehand|servers on demand):)/.test(line)) {
        if (pending) rows.push(pending)
        pending = ''
        if (tag) closing = '[/' + tag[1] + ']'
      }
    }
    pending += line
    if (closing && line.trimEnd() === closing) {
      rows.push(pending)
      pending = closing = ''
    }
  }
  if (pending) rows.push(pending)
  return rows.map((body) => {
    const kind = body.startsWith('[Always]')
      ? (['always', 'must'] as const)
      : body.startsWith('[Team member]')
        ? (['role', 'follow'] as const)
        : body.startsWith('[Project instructions]')
          ? (['projectGuide', 'follow'] as const)
          : /^\[(?:Project|Member) memory\]/.test(body)
            ? (['memory', 'know'] as const)
            : /^(?:Project|Member) skill /.test(body)
              ? (['skills', 'need'] as const)
              : /^MCP (?:via Freehand|servers on demand):/.test(body)
                ? (['servers', 'checked'] as const)
                : body.startsWith('Teammates:')
                  ? (['teammates', 'follow'] as const)
                  : (['supplied', 'follow'] as const)
    return { body, title: kind[0], force: kind[1] }
  })
}

/** Everything that Fledgent tells a member when a session starts, in the order in which it is sent. */
export function Told({ ctx, m, close }: { ctx: Ctx; m: TeamMember; close: () => void }) {
  const { t } = useI18n()
  const [client, choose] = useState<Client>(m.client ?? ctx.a.client)
  const [text, set] = useState('')
  const guide = clientFacts[client].guide
  const placement =
    guide.delivery === 'file'
      ? t('team.deliveryFile')
      : guide.delivery === 'append'
        ? t('team.deliveryAppend')
        : guide.delivery === 'developer'
          ? t('team.deliveryDeveloper')
          : t('team.exact')
  const projectFile = guide.names.length ? (
    <div className="edge">
      <b>{guide.names.join(' · ')}</b>
      <small>{t('team.guideFile')}</small>
    </div>
  ) : null
  useEffect(() => {
    let alive = true
    set('')
    if (demo)
      set(
        [
          '[Always]',
          ...m.always,
          '[/Always]',
          '[Team member]',
          m.name,
          m.title,
          m.prompt,
          '[/Team member]',
          '[Project instructions]',
          ctx.a.guidance,
          '[/Project instructions]',
          ...m.skills.own.map((s) => 'Member skill ' + s),
          'MCP servers on demand: ' + m.servers.own.join(', '),
        ].join('\n'),
      )
    else
      void teamRequest<{ instructions: string }>({
        op: 'teamPreview',
        id: ctx.a.id,
        client,
        member: m.id,
      })
        .then((v) => {
          if (alive) set(v.instructions)
        })
        .catch((e) => {
          if (alive) set(String(e))
        })
    return () => {
      alive = false
    }
  }, [client, m, ctx.a.id, ctx.a.guidance])
  return (
    <Modal name="teamPage wide" title={t('team.preview', { name: m.name })} close={close}>
      <div className="body">
        <div className="between wrap">
          <ClientPicker
            look="names"
            list={clientsHere(ctx.a, [client])}
            client={client}
            choose={choose}
          />
          <small>{t('team.size', { n: text.length.toLocaleString() })}</small>
        </div>
        <ol className="wins" aria-label={t('team.precedence')}>
          <li>{t('team.current')}</li>
          <li data-force="must">{t('team.always')}</li>
          <li>{t('team.role')}</li>
          <li>{t('team.projectLabel')}</li>
          <li>{t('team.noteLabel')}</li>
        </ol>
        <div className="told">
          <div className="edge">
            <b>{t('team.system', { client: names[client] })}</b>
          </div>
          {guide.delivery === 'file' && projectFile}
          <div className="edge ours">
            <b>{t('team.supplied')}</b>
            <small>{demo ? t('team.examplePreview') : placement}</small>
          </div>
          {text
            ? sections(text).map(({ body, title, force }, i) => (
                <div
                  key={i}
                  className={
                    'toldPart' + (title === 'projectGuide' || title === 'supplied' ? '' : ' own')
                  }
                  data-force={force}
                >
                  <div className="between">
                    <b>{t(`team.${title}`)}</b>
                    <span className="force">{t(`team.${force}`)}</span>
                  </div>
                  <pre>{body}</pre>
                </div>
              ))
            : t('team.load')}
          {guide.delivery !== 'file' && projectFile}
          <div className="edge">
            <b>{t('team.yourTask')}</b>
          </div>
        </div>
      </div>
    </Modal>
  )
}
