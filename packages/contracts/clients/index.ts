import { z } from 'zod'
import { claude } from './claude'
import { codex } from './codex'
import { opencode } from './opencode'
import type { ClientFacts, ClientFile } from './types'
export * from './types'

/**
 * All clients that Fledgent works with, in the order in which every page shows them. A new one is a
 * file like these and a name in this list. All other code asks here what a client can do, and never
 * which one it is. engines/clients has the list of the programs, and a test compares the two.
 */
const files = [claude, codex, opencode] as const

type IdsOf<T extends readonly ClientFile[]> = { [I in keyof T]: T[I]['id'] }
export const clients = files.map((c) => c.id) as unknown as IdsOf<typeof files>
export const Client = z.enum(clients)
export type Client = z.infer<typeof Client>

/** An object with one value for every client. */
export const each = <T>(value: (client: Client) => T) =>
  Object.fromEntries(clients.map((c) => [c, value(c)])) as Record<Client, T>

/** What holds for a client whose file says nothing about it. */
const usual = {
  toolName: (server, tool) => `mcp__${server}__${tool}`,
  guide: { names: [] },
  memory: {},
  freehand: { bash: 'bash', replaced: [], kept: [], off: { tools: {}, strict: {} } },
  look: {
    signs: { ask: '›', say: '•', step: '•', result: '' },
    head: ({ tool }) => ({ name: tool }),
  },
} satisfies Partial<ClientFile>
/** What each of them is called, looks like and can do. */
export const clientFacts = Object.fromEntries(
  files.map((c) => [c.id, { ...usual, ...c }]),
) as unknown as Record<Client, ClientFacts>
