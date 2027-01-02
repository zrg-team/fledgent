import type { Locale } from '@fledgent/i18n'
import type { Request, Ask, Client, ResultText } from '@fledgent/contracts'
import type { ComponentType, Ref } from 'react'

export type AppSetup = { app: string; example?: string } | { agent: string } | { settings: true }
export type ClientSetupProps = {
  change: () => void
  connected: () => void
  offline?: () => void
  returnTo?: AppSetup
}

/** Optional capabilities supplied before the UI starts. Desktop and the local server keep their own defaults. */
export interface ProjectHost {
  request(message: Request | Ask): Promise<Response>
  runUnavailable?: (locale: Locale) => string
  canPreview(path: string): boolean
  preview(path: string, read: (path: string) => Promise<ResultText>): Promise<{ url: string; page: string }>
  ProjectPicker: ComponentType<{
    pick: Ref<() => void>
    choose: (root: string) => void
  }>
  projectFolder: string
  setupClient: Client
  resumeSetup?: 'project' | AppSetup
  /** The host prepares the connection. GetClient owns the login terminal. */
  clientSetup?: {
    installed: boolean
    usesAccount: boolean
    desktopOnly: (locale: Locale) => string
    Connection: ComponentType<ClientSetupProps>
    sync: () => Promise<void>
  }
  Export: ComponentType<{ root: string }>
  Settings: ComponentType<{ signIn: () => void }>
}

export let projectHost: ProjectHost | undefined
export function provideHost(host: ProjectHost) {
  projectHost = host
}
