import type { Locale } from '@fledgent/i18n'
import type { Request, Ask } from '@fledgent/contracts'
import type { ComponentType } from 'react'
import type { AppCtx } from '../app/context'

/** Optional capabilities supplied before the UI starts. Desktop and the local server keep their own defaults. */
export interface ProjectHost {
  request(message: Request | Ask): Promise<Response>
  runUnavailable?: (locale: Locale) => string
  canPreview: boolean
  Import: ComponentType<{ ctx: Pick<AppCtx, 'addProject' | 'openProject'>; close: () => void }>
  Export: ComponentType<{ root: string }>
  Status: ComponentType
}

export let projectHost: ProjectHost | undefined
export function provideHost(host: ProjectHost) {
  projectHost = host
}
