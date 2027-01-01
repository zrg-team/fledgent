import {
  clientFacts,
  RunModelId,
  type Client,
  type RunModel,
  type RunOptions,
  type View,
} from '@fledgent/contracts'
import { SlidersHorizontal } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { runModels } from '../../services/api'

const valid = (model: string, provider?: boolean) =>
  RunModelId.safeParse(model).success && (!provider || /^[^/]+\/.+$/.test(model))

/** Start with the current project's choices. An edit belongs to this launch and client alone. */
export function useRunOptions(a: View | undefined, client: Client, session = '') {
  const key = [a?.id, client, session].join(':')
  const [draft, set] = useState<{ key: string; value: RunOptions; custom: boolean }>()
  const saved = a?.settings.runDefaults?.[client] ?? {}
  const edit = draft?.key === key ? draft : undefined
  const value = edit?.value ?? saved
  const choices = clientFacts[client].run
  const invalid = value.model !== undefined && !valid(value.model, choices?.provider)
  const changed = value.model !== saved.model || value.effort !== saved.effort
  return {
    a,
    client,
    choices,
    saved,
    value,
    options: changed ? value : undefined,
    invalid,
    custom: edit?.custom,
    change: (value: RunOptions, custom = false) => set({ key, value, custom }),
    reset: () => set(undefined),
  }
}
type Selection = ReturnType<typeof useRunOptions>

type Props = {
  run: Selection
  disabled?: boolean
  /** Where nothing else saves: gets each finished choice, and an ID only once it is written. */
  keep?: (value: RunOptions) => void
}

/** Include the IDs used in this project and allow models the client has yet to list. */
export function RunFields({ run, disabled, keep }: Props) {
  const { t } = useI18n()
  const { a, client, choices, saved, value, custom, change } = run
  const [cache, setCache] = useState<{ client: Client; models: RunModel[] }>()
  useEffect(() => {
    if (!choices?.cached) return
    let active = true
    runModels(client)
      .then((models) => active && setCache({ client, models }))
      .catch(() => {}) // Client aliases and custom IDs still work without a cache.
    return () => {
      active = false
    }
  }, [client, choices])
  const local = cache?.client === client ? cache.models : undefined
  // A delayed cache must not make the selected ID disappear from the list.
  const selected = !custom && value.model
  const models = useMemo(() => {
    if (!choices) return []
    const ids = new Set(local?.length ? local.map((m) => m.model) : choices.models)
    if (saved.model) ids.add(saved.model)
    if (selected) ids.add(selected)
    for (const row of a?.report?.rows ?? []) {
      if (row.client === client && row.model !== 'unknown' && valid(row.model, choices.provider))
        ids.add(row.model)
    }
    return [...ids]
  }, [choices, client, local, saved.model, selected, a?.report])
  if (!choices) return null
  const { model, effort } = value
  const levels = (id?: string) => {
    if (choices.provider && !id) return []
    const known = local?.find((m) => m.model === id)?.efforts
    return known?.length ? choices.efforts.filter((e) => known.includes(e)) : choices.efforts
  }
  const available = levels(model)
  const select = (id: string) => {
    const custom = id === '*'
    const model = custom ? '' : id || undefined
    const next = { model, effort: effort && levels(model).includes(effort) ? effort : undefined }
    change(next, custom)
    if (!custom) keep?.(next)
  }
  const written = () => {
    if (!model || model === saved.model) run.reset()
    else if (!run.invalid) keep?.(value)
  }
  const own = t('terminals.clientDefault')
  const needsModel = choices.provider && !model
  return (
    <div className="runFields">
      <label>
        <span>{t('common.model')}</span>
        <select
          value={custom ? '*' : (model ?? '')}
          disabled={disabled}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">{own}</option>
          {models.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
          <option value="*">{t('terminals.otherModel')}</option>
        </select>
      </label>
      <label>
        <span>{t('terminals.effort')}</span>
        <select
          disabled={disabled || !available.length || run.invalid}
          value={effort ?? ''}
          onChange={(e) => {
            const next = { model, effort: e.target.value || undefined }
            change(next, custom)
            keep?.(next)
          }}
        >
          <option value="">{needsModel ? t('terminals.modelFirst') : own}</option>
          {effort && !available.includes(effort) && <option value={effort}>{effort}</option>}
          {available.map((id) => (
            <option key={id} value={id}>
              {t.maybe('terminals.effort_' + id) ?? id}
            </option>
          ))}
        </select>
      </label>
      {custom && (
        <label>
          <span>{t('terminals.modelId')}</span>
          <input
            autoFocus
            spellCheck={false}
            autoComplete="off"
            maxLength={160}
            placeholder={choices.models[0]}
            disabled={disabled}
            value={model ?? ''}
            aria-invalid={run.invalid}
            onChange={(e) => change({ model: e.target.value.trim(), effort }, true)}
            onBlur={keep && written}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                e.stopPropagation()
                // Leaving the field saves it.
                if (keep) e.currentTarget.closest('.runFields')?.querySelector('select')?.focus()
              } else if (e.key === 'Escape' && keep) run.reset()
            }}
          />
        </label>
      )}
      {choices.provider && run.invalid ? (
        <small>{t('terminals.providerModel')}</small>
      ) : run.invalid && model ? (
        <small role="alert">{t('terminals.invalidModel')}</small>
      ) : null}
    </div>
  )
}

/** Keep the single-click start on compact toolbars. */
export function RunMenu({ run }: { run: Selection }) {
  const { t } = useI18n()
  const [open, show] = useState(false)
  const at = useRef<HTMLButtonElement>(null)
  if (!run.choices) return null
  const label = t('terminals.runOptions')
  const close = () => {
    if (run.invalid) run.reset()
    show(false)
  }
  return (
    <>
      <button
        ref={at}
        type="button"
        className="iconBtn runButtonOptions"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-main={!!run.options || undefined}
        data-changed={!!run.options || undefined}
        data-tip={[label, run.value.model, run.value.effort].filter(Boolean).join(' · ')}
        onClick={() => (open ? close() : show(true))}
      >
        <SlidersHorizontal />
      </button>
      {open && (
        <Popover name="runMenu" at={at} label={label} align="right" close={close}>
          <RunFields run={run} />
        </Popover>
      )}
    </>
  )
}
