import { clients, maxMemory, type Client, type Memory } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { Check, Copy, ListPlus, PencilLine, X } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { isLost } from '../memory/model'
import { useFull } from '../memory/useFull'
import { Quick, Remove, Scroll } from './parts'

/** What a memory says and who knows it. It is changed, brought back to all sessions or deleted here. */
export function OneMemory({ ctx, m, moved }: { ctx: Ctx; m: Memory; moved: (id: string) => void }) {
  const { t } = useI18n()
  const found = useFull(m.id),
    full = found?.id === m.id ? found.full : undefined
  const [draft, write] = useState<string>(),
    [problem, setProblem] = useState<Text>('')
  const text = full?.text.trim() ?? m.text
  async function change(act: () => Promise<{ id: string | null }>) {
    setProblem('')
    try {
      const { id } = await act()
      if (id && id !== m.id) moved(id)
      return true
    } catch (e) {
      setProblem(toText(e))
      return false
    }
  }
  const save = (text: string, wanted: Client[] = m.clients) =>
    change(() =>
      ctx.remember({
        op: 'memorySave',
        ...{ item: m.id, seen: full!.seen, place: m.place, kind: m.kind, title: m.title },
        ...{ text, clients: wanted },
      }),
    )
  async function keep() {
    if (!(await save(draft!))) return false
    write(undefined)
    return true
  }
  return (
    <>
      {draft === undefined ? (
        <Scroll>
          <p className="whText">{text}</p>
        </Scroll>
      ) : (
        <textarea
          autoFocus
          rows={4}
          maxLength={maxMemory}
          aria-label={t('memory.textField')}
          value={draft}
          onChange={(e) => write(e.target.value)}
        />
      )}
      {isLost(m) && <small data-asks>{t('memory.reach_lost')}</small>}
      {problem && <small data-asks>{translateText(problem, t)}</small>}
      <div className="whActs">
        {draft !== undefined ? (
          <>
            <Quick
              icon={Check}
              as="main"
              name={t('common.save')}
              disabled={!draft.trim() || draft.trim() === text}
              act={keep}
            />
            <Quick icon={X} name={t('common.cancel')} act={() => write(undefined)} />
          </>
        ) : (
          <>
            {isLost(m) && (
              <Quick
                icon={ListPlus}
                as="asks"
                name={t('memory.putOnList')}
                disabled={!full}
                act={() => save(full!.text)}
              />
            )}
            {m.edits && (
              <Quick
                icon={PencilLine}
                name={t('memory.edit')}
                disabled={!full}
                act={() => write(full!.text.trimEnd())}
              />
            )}
            <Quick icon={Copy} name={t('common.copy')} plain act={async () => ctx.copy(text)} />
            {m.edits && (
              <Remove
                name={t('memory.remove')}
                act={() =>
                  change(() => ctx.remember({ op: 'memoryRemove', item: m.id, seen: full?.seen }))
                }
              />
            )}
          </>
        )}
        <span className="whKnow" title={t('memory.known')}>
          {clients.map(
            (c, i) =>
              m.clients.includes(c) && (
                <span key={c} title={names[c]}>
                  <Logo index={i} />
                </span>
              ),
          )}
        </span>
      </div>
    </>
  )
}
