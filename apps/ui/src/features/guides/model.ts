import {
  clientFacts,
  clients,
  type Client,
  type GuideFile,
  type Guides,
  type View,
} from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { onComputer } from '../../lib/agent'
import { names } from '../../lib/clients'
import { lastPart } from '../../lib/paths'

/** The text that comes from Fledgent itself. It has a row beside the files. */
export const ownGuide = 'fledgent'

/** A short name for the map. The details have the whole path. */
export function shortName({ kind, label, clients: [writer] }: GuideFile, t: Translator) {
  if (kind === 'memory' && writer) return t('guides.memory', { client: names[writer] })
  if (/^https?:/.test(label)) return new URL(label).host
  const parts = label.split(/[\\/]/)
  // A file above the project is known by its folder, and `~` says that it is for all projects.
  return parts.length > 3 ? '…/' + parts.slice(-2).join('/') : label
}

/** Clients that start with nothing about this project, as far as they are on this computer. */
export const without = (a: View, guides: Guides) =>
  onComputer(a).filter((c) => guides.without.includes(c))

/** The names that a client looks for first, such as AGENTS.md. */
export const usualNames = [...new Set(clients.flatMap((c) => clientFacts[c].guide.names.slice(0, 1)))]

/** Why a client does not read a file that another one reads. */
export function whyNot({ kind, scope, path, clients: [reader] }: GuideFile, c: Client, t: Translator) {
  if (kind === 'memory' || kind === 'rules' || kind === 'import')
    return t('guides.not_only', { client: reader ? names[reader] : '' })
  if (kind === 'named') return t('guides.not_named')
  if (scope === 'user' || scope === 'machine') return t('guides.not_home')
  const { names: wanted, around } = clientFacts[c].guide,
    [own] = wanted,
    file = lastPart(path)
  if (!own) return t('guides.not_any')
  if (!wanted.includes(file)) return t('guides.not_name', { own, file })
  if (scope === 'around' && !around) return t('guides.not_around')
  return own === file ? t('guides.not_other') : t('guides.not_first', { own, file })
}

export const readers = (file: GuideFile) => clients.filter((c) => file.clients.includes(c))
