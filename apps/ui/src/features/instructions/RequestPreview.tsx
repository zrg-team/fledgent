import type { Client } from '@fledgent/contracts'
import { Braces, Copy, ScrollText, UsersRound } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { guidePlacement, names } from '../../lib/clients'
import { ClientPick, limited, type Scope } from './Clients'
import { filesFor } from './model'

export function RequestPreview({
  book,
  a,
  initial,
  copy,
  held,
}: Scope & { initial?: Client; copy: (s: string) => void; held: boolean }) {
  const { t } = useI18n()
  const [client, choose] = useState(initial)
  const [after, step] = useState(false),
    [raw, json] = useState(false)
  const route = client ? guidePlacement(client, t) : t('instructions.input')
  const files = client ? filesFor(book.files, client) : []
  const partial =
    limited(files) ||
    book.gaps.some((g) => g.state === 'unread' && (!client || g.without.includes(client)))
  const instructions = client
    ? [
        { source: t('guides.own'), delivery: route, text: book.policy },
        { source: t('instructions.added'), delivery: route, text: book.additions(client) },
        ...files.map((f) => ({ source: f.label, text: f.text })),
      ].filter((x) => x.text)
    : [{ source: t('instructions.unified'), text: book.unified }]
  const tool = {
    name: 'list_files',
    description: t('instructions.list'),
    input_schema: { type: 'object', properties: { folder: { type: 'string' } }, required: ['folder'] },
  }
  const messages = [
    { role: 'user', content: t('instructions.question') },
    ...(after
      ? [
          {
            role: 'assistant',
            tool_call: { id: 'call_1', name: tool.name, arguments: { folder: '.' } },
          },
          { role: 'tool', tool_call_id: 'call_1', content: 'README.md\nsrc/' },
        ]
      : []),
  ]
  const request = { instructions, tools: [tool], messages }
  const formatted = JSON.stringify(request, null, 2)
  return (
    <>
      {book.own.length > 0 && (
        <div className="igSegment">
          <button aria-pressed={!client} onClick={() => choose(undefined)}>
            <ScrollText />
            {t('instructions.scope')}
          </button>
          <ClientPick
            a={a}
            book={book}
            label={t('instructions.byClient')}
            client={book.own.length > 1 ? client : undefined}
            choose={choose}
          >
            {!client ? (
              <>
                <UsersRound />
                {t('instructions.byClient')}
              </>
            ) : book.own.length === 1 ? (
              names[client]
            ) : undefined}
          </ClientPick>
        </div>
      )}
      <small>{t('instructions.illustration')}</small>
      {held && <span className="igWarn">{t('instructions.draftNote')}</span>}
      {partial && <span className="igWarn">{t('instructions.partial')}</span>}
      <div className="igSegment">
        {[false, true].map((on, i) => (
          <button key={i} aria-pressed={after === on} onClick={() => step(on)}>
            {i + 1} · {t(on ? 'instructions.after' : 'instructions.first')}
          </button>
        ))}
      </div>
      <div className="igFlex">
        <button className="link" onClick={() => json(!raw)}>
          <Braces />
          {t(raw ? 'instructions.read' : 'instructions.json')}
        </button>
        <button className="link" onClick={() => copy(formatted)}>
          <Copy />
          {t('instructions.copyJson')}
        </button>
      </div>
      {raw ? (
        <pre>{formatted}</pre>
      ) : (
        <>
          <section className="igCard igInput">
            <strong>{t('instructions.input')}</strong>
            {client && (
              <small>
                {names[client]} · {route}
              </small>
            )}
            {!instructions.length && <p>{t('instructions.empty')}</p>}
            {instructions.map((x, i) => (
              <details key={x.source + i} open={!i}>
                <summary>{client ? x.source : t('instructions.full')}</summary>
                <pre>{x.text || t('instructions.empty')}</pre>
              </details>
            ))}
          </section>
          <details>
            <summary>
              {t('instructions.tools')} · {tool.name}
            </summary>
            <pre>{JSON.stringify(tool, null, 2)}</pre>
          </details>
          <h3>{t('instructions.messages')}</h3>
          {messages.map((msg, i) => (
            <div className="igMessage" key={i}>
              <small>
                {t(
                  msg.role === 'user'
                    ? 'instructions.user'
                    : msg.role === 'tool'
                      ? 'instructions.result'
                      : 'instructions.call',
                )}
              </small>
              <pre>{msg.content ?? JSON.stringify(msg, null, 2)}</pre>
            </div>
          ))}
        </>
      )}
    </>
  )
}
