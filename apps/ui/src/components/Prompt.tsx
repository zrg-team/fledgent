import { Copy } from 'lucide-react'
import type { Ctx } from '../app/context'
import { useI18n } from '../i18n/I18nProvider'

/** What the agent is told when a session starts, or any other text to copy. */
export function Prompt({ ctx, text, title }: { ctx: Ctx; text?: string; title?: string }) {
  const { t } = useI18n()
  const a = ctx.a,
    body =
      text ??
      a.guidance ??
      [
        t('common.promptFallback'),
        ...[...a.policy.automatic, ...a.policy.checks].map((c) => c.command),
        ...a.policy.rules.map((n) => n.text),
        ...(a.policy.skills || []).map((s) => (s.file ? s.description : s.body)),
      ].join('\n')
  return (
    <div className="codeblock">
      <div className="between">
        {title ?? t('common.promptTitle')}
        <button
          type="button"
          className="iconBtn small"
          data-tip={t('common.copyContent')}
          aria-label={t('common.copyContent')}
          onClick={() => ctx.copy(body)}
        >
          <Copy />
        </button>
      </div>
      <pre>{body}</pre>
    </div>
  )
}
