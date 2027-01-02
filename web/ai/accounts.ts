import { noteOpening } from '../loader/src/opening.ts'
import { isRecord } from '../loader/src/settings.ts'
import { Refusal, type Args, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { whileAwaited } from './jobs.ts'
import { hiddenAlready } from './private.ts'

export const ENDS = Symbol('ends')
export const IS_SEEN = Symbol('seen')

export interface Account {
  id: string
  name: string
  active: boolean
  expired: boolean
  [ENDS]?: number
  [IS_SEEN]?: boolean
}

export function accountsIn(answer: unknown): Account[] {
  return (Array.isArray(answer) ? answer : [answer]).flatMap((one: unknown) => {
    if (!isRecord(one)) return []
    const { id, name } = isRecord(one.profile) ? one.profile : { id: one.user_id, name: one.user_id }
    if (typeof id !== 'string' || typeof name !== 'string') return []
    const ends = Date.parse(String(one.expires))
    const isSeen = isRecord(one.profile) && Array.isArray(one.profile.skins) && one.profile.skins.length > 0
    return [hiddenAlready({ id, name, active: one.active === true, expired: !(ends > Date.now()), [ENDS]: ends, [IS_SEEN]: isSeen }, 'id', 'name')]
  })
}

const SERVICES = {
  minecraft: { name: 'Minecraft', read: 'minecraftAccounts', signIn: 'signInMinecraft', switchTo: 'switchMinecraft', signOut: 'signOutMinecraft', field: 'user' },
  modrinth: { name: 'Modrinth', read: 'modrinthAccounts', signIn: 'signInModrinth', switchTo: 'switchModrinth', signOut: 'signOutModrinth', field: 'userId' },
} as const
type Service = keyof typeof SERVICES

const SIGN_IN_ENDS_MS = 10 * 60 * 1000
const FAILS_EARLY_MS = 3000
const OPENS_AGAIN_MS = 60 * 1000
const ANSWER_FIRST_MS = 1500
const SIGNED_IN = 'modranth:ai:signed-in'
const TOO_LATE = 'Nobody signed in within 10 minutes, so the app stopped waiting.'

interface SignIn {
  since: number
  isLate: boolean
}

function serviceOf({ service = 'minecraft' }: Args): Service {
  if (service === 'minecraft' || service === 'modrinth') return service
  throw new Refusal('BAD_REQUEST', '"service" is minecraft or modrinth.')
}

export function accountHands(app: App): Record<string, Hand> {
  const going = new Map<Service, SignIn>()
  const last = new Map<Service, string>()

  const wasSignedIn = (): boolean => {
    try {
      const is = app.win.sessionStorage.getItem(SIGNED_IN) === 'modrinth'
      if (is) app.win.sessionStorage.removeItem(SIGNED_IN)
      return is
    } catch {
      return false
    }
  }
  if (wasSignedIn()) last.set('modrinth', 'done')

  const readAccounts = async (service: Service): Promise<Account[]> => {
    const accounts = await app.call<Account[]>(SERVICES[service].read)
    if (service === 'minecraft' || !accounts.length) return accounts
    const users = await app.api().publicApi.getMany<{ id: string; username: string }>('/v2/users', accounts.map(({ id }) => id)).catch(() => [])
    const names = new Map(users.map(({ id, username }) => [id, username]))
    return accounts.map((account) => hiddenAlready({ ...account, name: names.get(account.id) ?? account.name }, 'id', 'name'))
  }

  const isReachable = (service: Service): Promise<boolean> => (service === 'minecraft' ? app.call('minecraftReachable') : app.api().publicApi.get('/v2/tag/loader')).then(() => true, (e) => {
    if (e instanceof Refusal && e.code === 'CHANGED') throw e
    return false
  })

  const showCard = (accounts: Account[]) => {
    if (accounts.some(({ active, expired }) => active && expired)) return
    void Promise.resolve().then(() => app.api().rootProvide<{ value?: { refreshValues?(): Promise<void> } | null }>('modrinth:minecraftAccounts')?.value?.refreshValues?.()).catch(() => {})
  }

  const loadAgain = () => app.win.setTimeout(() => {
    noteOpening(app.win)
    app.win.location.reload()
  }, ANSWER_FIRST_MS)

  const readOne = async (service: Service, id: string): Promise<Account> => {
    const found = (await readAccounts(service)).find((one) => one.id === id)
    if (!found) throw new Refusal('NOT_FOUND', `No ${SERVICES[service].name} account with the id "${id}" is signed in.`)
    return found
  }

  const showAll = async (service: Service) => {
    const accounts = await readAccounts(service)
    if (service === 'minecraft') showCard(accounts)
    return { accounts }
  }

  const changeWith = async (service: Service, what: 'switchTo' | 'signOut', { id, name, expired }: Account, args: Args) => {
    const { [what]: command, field } = SERVICES[service]
    const isExpired = command === 'switchModrinth' && expired
    await app.consent.allowOnce({ action: command, target: isExpired ? `${id} expired` : id, name, isExpired }, args)
    await app.change(command, { [field]: id }, args)
    if (service === 'minecraft') return showAll(service)
    try {
      return { ...(await showAll(service)), reload: true }
    } finally {
      loadAgain()
    }
  }

  const end = (service: Service, mine: SignIn, how: string, accounts: Account[] = []) => {
    if (going.get(service) !== mine) return
    going.delete(service)
    last.set(service, how)
    if (how !== 'done') return
    if (service === 'minecraft') return showCard(accounts)
    try {
      app.win.sessionStorage.setItem(SIGNED_IN, service)
    } catch {}
    loadAgain()
  }

  const begin = async (service: Service, sent: Record<string, unknown>, args: Args): Promise<void> => {
    const mine: SignIn = { since: Date.now(), isLate: false }
    let timer: number | null = null
    const work = app.change<Account[]>(SERVICES[service].signIn, sent, args, () => {
      mine.since = Date.now()
      going.set(service, mine)
      last.delete(service)
      if (service === 'modrinth') {
        timer = app.win.setTimeout(() => {
          mine.isLate = true
          void app.call('stopModrinthSignIn').catch(() => {})
        }, SIGN_IN_ENDS_MS)
      }
    }).finally(() => {
      if (timer !== null) app.win.clearTimeout(timer)
    })
    const ended = work.then((accounts) => {
      const isLate = Date.now() - mine.since >= SIGN_IN_ENDS_MS
      end(service, mine, accounts.length ? 'done' : isLate ? TOO_LATE : 'closed', accounts)
    }, (e) => {
      const why = e instanceof Refusal ? e.message : ''
      end(service, mine, mine.isLate ? TOO_LATE : why)
      throw e
    })
    await whileAwaited(app, args, ended, FAILS_EARLY_MS)
  }

  return {
    async accounts(args) {
      const service = serviceOf(args)
      const [reachable, accounts] = await Promise.all([isReachable(service), readAccounts(service)])
      const how = last.get(service)
      return { reachable, accounts, ...(going.has(service) && { signingIn: true }), ...(how && { lastSignIn: how }) }
    },
    async signIn(args) {
      const service = serviceOf(args)
      const { name, signIn: action } = SERVICES[service]
      const isOpen = () => {
        const since = going.get(service)?.since
        return since !== undefined && (service === 'minecraft' || Date.now() - since < OPENS_AGAIN_MS)
      }
      if (isOpen()) return { state: 'open' }
      const sent = service === 'minecraft' ? {} : { flow: 'sign-in', addAccount: (await app.call<Account[]>('modrinthAccounts')).length > 0 }
      await app.consent.allowOnce({ action, target: service, name }, args)
      if (!isOpen()) await begin(service, sent, args)
      return { state: 'open' }
    },
    async switchAccount(args) {
      const service = serviceOf(args)
      const account = await readOne(service, textOf(args, 'id'))
      return account.active ? { accounts: await readAccounts(service) } : changeWith(service, 'switchTo', account, args)
    },
    async signOut(args) {
      const service = serviceOf(args)
      return changeWith(service, 'signOut', await readOne(service, textOf(args, 'id')), args)
    },
  }
}
