import type { Client } from '../index'
import type { GetFacts } from '../types'
import { claude } from './claude'
import { codex } from './codex'
import { opencode } from './opencode'

/**
 * How to install each client and sign in with it. It is apart from what else is known about them,
 * because only people without a client ever need it: the page loads `@fledgent/contracts/get` with the
 * step that shows it. A client that is not here is not offered.
 */
export const getFacts: Partial<Record<Client, GetFacts>> = { claude, codex, opencode }
