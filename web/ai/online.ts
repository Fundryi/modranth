import { RequestError } from '../loader/src/public-api.ts'
import { ENDS, type Account } from './accounts.ts'
import { Refusal, type Args } from './api.ts'
import type { App } from './app.ts'
import type { CLIENT_CHANGES, CLIENT_READS } from './commands.ts'
import { ensureInTime } from './guards.ts'

type Service = 'minecraft' | 'modrinth'

const MINUTE = 60 * 1000
const LOGINS = {
  minecraft: { name: 'Minecraft', read: 'minecraftAccounts', renewsBefore: 6 * MINUTE, help: 'Ask the user to open the page with the skins in the Modrinth App or to start the game once, that renews the login. Then make the same call again.' },
  modrinth: { name: 'Modrinth', read: 'modrinthAccounts', renewsBefore: MINUTE, help: 'Ask the user to close the Modrinth App and start it again while he is online, that renews the login. If he is signed out then, he signs in again in the account menu of the app.' },
} as const

export const ANYWAY: Args = { until: Infinity }

export class OnlineRefusal extends Refusal {
  isUnsure: boolean
  mayBeSo: boolean

  constructor(code: string, text: string, isUnsure = false, mayBeSo = isUnsure) {
    super(code, text)
    this.isUnsure = isUnsure
    this.mayBeSo = mayBeSo
  }
}

export interface Modrinth {
  id: string
  read<T>(call: (typeof CLIENT_READS)[number], ...sent: unknown[]): Promise<T>
  change<T>(call: (typeof CLIENT_CHANGES)[number], request: Args, ...sent: unknown[]): Promise<T>
  follow(project: string, on: boolean, request: Args): Promise<unknown>
}

export async function ensureLogin(app: App, service: Service, who?: string, lasts: number = LOGINS[service].renewsBefore): Promise<Account> {
  const { name, read, help } = LOGINS[service]
  const account = (await app.call<Account[]>(read)).find(({ active }) => active)
  if (!account) throw new Refusal('SIGNED_OUT', `No ${name} account is signed in. manage_account do=sign_in opens the window for it.`)
  if (who !== undefined && account.id !== who) throw new Refusal('NOT_READY', `The user has switched to another ${name} account in the meantime, so this stopped here. Look again before you repeat it.`)
  if (!((account[ENDS] ?? 0) > Date.now() + lasts)) throw new Refusal('SIGNED_OUT', `The saved ${name} login has run out or is about to. Nothing was sent with it, because the app signs the account out when it cannot renew the login. ${help}`)
  return account
}

function onlineRefusalOf(e: unknown): Refusal {
  if (e instanceof Refusal) return e
  if (!(e instanceof RequestError)) return new Refusal('CHANGED', 'This version of the Modrinth App does not work with the MCP server here. The user can do it on modrinth.com.')
  const { status } = e
  if (status === 429) return new OnlineRefusal('APP_ERROR', 'Modrinth asks to wait, because there were too many requests. Try again in some minutes.')
  if (status === 401 || status === 403) return new OnlineRefusal('REFUSED', 'Modrinth does not allow this with the login of the user. For collections his email address has to be confirmed on modrinth.com. Otherwise he signs out and in again in the app.')
  if (status === 404) return new OnlineRefusal('NOT_FOUND', 'Modrinth does not know this, or the user may not see it.', false, true)
  if (status >= 400 && status < 500 && status !== 408) return new OnlineRefusal('REFUSED', 'Modrinth refused this. A name or description may not be allowed, or the user has as many collections as he may have.', false, true)
  return new OnlineRefusal('APP_ERROR', 'Modrinth does not answer right now.', true)
}

export async function openModrinth(app: App, args: Args): Promise<Modrinth> {
  app.consent.ensureMay(['collections'], args)
  const { id } = await ensureLogin(app, 'modrinth')
  const send = async <T>(work: () => Promise<T>, request?: Args): Promise<T> => {
    await ensureLogin(app, 'modrinth', id)
    if (request) ensureInTime(request)
    if (request && request !== ANYWAY) app.consent.ensureStillMay(request)
    try {
      return await work()
    } catch (e) {
      throw onlineRefusalOf(e)
    }
  }
  const call = <T>(name: string, sent: unknown[]) => {
    const [module = '', method = ''] = name.split('.')
    return app.api().callClient<T>(module, method, ...sent)
  }
  return {
    id,
    read: (name, ...sent) => send(() => call(name, sent)),
    change: (name, request, ...sent) => send(() => call(name, sent), request),
    follow: (project, on, request) => send(() => app.api().requestClient(on ? 'POST' : 'DELETE', `/project/${project}/follow`), request),
  }
}

export async function ensureDone(send: () => Promise<unknown>, isDone: () => Promise<boolean>): Promise<void> {
  let why: OnlineRefusal | null = null
  try {
    await send()
  } catch (e) {
    if (!(e instanceof OnlineRefusal) || !e.mayBeSo) throw e
    why = e
  }
  const done = await isDone().catch(() => null)
  if (done || (done === null && !why)) return
  if (done === null && why?.isUnsure) throw new Refusal('LOST', 'Modrinth stopped answering, so it is not known whether this was changed. Look at it again before you repeat it.')
  throw why ?? new Refusal('APP_ERROR', 'Modrinth said yes, but the change is not there. Look at it again before you repeat it.')
}
