import { clients, type Client, type GuideFile, type Guides, type View } from '@fledgent/contracts'
import type { Key, Translator } from '@fledgent/i18n'
import { onComputer } from '../../lib/agent'

/** The text that comes from Fledgent itself. It has a row beside the files. */
export const ownGuide = 'fledgent'

/** A short name for the map. The details have the whole path. */
export function shortName({ kind, label }: GuideFile, t: Translator) {
  if (kind === 'memory') return t('guides.memory')
  if (/^https?:/.test(label)) return new URL(label).host
  const parts = label.split(/[\\/]/)
  // A file above the project is known by its folder, and `~` says that it is for all projects.
  return parts.length > 3 ? '…/' + parts.slice(-2).join('/') : label
}

/** Clients that start with nothing about this project, as far as they are on this computer. */
export const without = (a: View, guides: Guides) =>
  onComputer(a).filter((c) => guides.without.includes(c))

/** Why a client does not read a file that another one reads. */
export function whyNot(file: GuideFile, c: Client): Extract<Key, `guides.not_${string}`> {
  if (file.kind === 'memory' || file.kind === 'rules' || file.kind === 'import')
    return 'guides.not_claudeOnly'
  if (file.kind === 'named') return 'guides.not_named'
  if (file.scope === 'user' || file.scope === 'machine') return 'guides.not_home'
  if (file.kind === 'claude') return c === 'codex' ? 'guides.not_codex' : 'guides.not_agentsFirst'
  if (c === 'claude') return 'guides.not_claudeFirst'
  return c === 'codex' && file.scope === 'around' ? 'guides.not_around' : 'guides.not_other'
}

export const readers = (file: GuideFile) => clients.filter((c) => file.clients.includes(c))
