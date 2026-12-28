import { quoted, Refusal, type Args, type AskUser, type Once } from './api.ts'
import { ensureInTime } from './guards.ts'

export interface About {
  id: string | symbol
  name: string
}

export interface Consent {
  allow(about: About, args: Args): Promise<void>
  allowOnce(once: Once, args: Args): Promise<void>
  check(about: About): void
  isAllowed(id: string): boolean
  own(id: string): void
  end(): void
}

export const MODRANTH = Symbol('modranth')
export const NEW = Symbol('new')
const NO_LASTS_MS = 5 * 60 * 1000
const UNUSED_YES_LASTS_MS = 5 * 60 * 1000

export function createConsent(ask: AskUser, asks: () => boolean): Consent {
  const allowed = new Set<string | symbol>()
  const refused = new Map<string | symbol, number>()
  const allowedOnce = new Map<string, number>()
  const takeYes = (key: string) => {
    const given = allowedOnce.get(key) ?? -Infinity
    allowedOnce.delete(key)
    return Date.now() - given < UNUSED_YES_LASTS_MS
  }
  const check: Consent['check'] = ({ id, name }) => {
    if (!asks() || allowed.has(id)) return
    if (Date.now() - (refused.get(id) ?? -Infinity) < NO_LASTS_MS) throw new Refusal('REFUSED', `The user said no for ${quoted(name)}. Do not ask again unless the user tells you to.`)
  }
  return {
    check,
    isAllowed: (id) => allowed.has(id),
    own(id) {
      allowed.add(id)
    },
    end() {
      allowed.clear()
      allowedOnce.clear()
      ask.end()
    },
    async allow({ id, name }, args) {
      ensureInTime(args)
      check({ id, name })
      if (!asks() || allowed.has(id)) return
      const answer = await ask(id === MODRANTH ? 'modranth' : id === NEW ? 'new' : { id: `instance:${String(id)}`, name }, (said) => {
        if (said === 'yes') allowed.add(id)
        else refused.set(id, Date.now())
      }, args)
      if (answer === 'no') throw new Refusal('REFUSED', `The user said no for ${quoted(name)}.`)
      if (answer === 'waiting') throw new Refusal('WAITING_FOR_USER', `The Modrinth App asks the user whether an AI may do this in ${quoted(name)}. Tell the user to answer there, then call again.`)
    },
    async allowOnce(once, args) {
      ensureInTime(args)
      const key = `once:${JSON.stringify([once.action, once.target, once.lines ?? []])}`
      if (takeYes(key)) return
      if (Date.now() - (refused.get(key) ?? -Infinity) < NO_LASTS_MS) throw new Refusal('REFUSED', 'The user said no to exactly this. Do not ask again unless the user tells you to.')
      const answer = await ask({ id: key, name: once.name, once }, (said) => {
        if (said === 'yes') allowedOnce.set(key, Date.now())
        else refused.set(key, Date.now())
      }, args)
      if (answer === 'no') throw new Refusal('REFUSED', 'The user said no to this.')
      if (answer === 'waiting') throw new Refusal('WAITING_FOR_USER', 'The Modrinth App asks the user about exactly this. Tell the user to answer there, then make the same call again.')
      ensureInTime(args)
      if (!takeYes(key)) throw new Refusal('NOT_READY', 'The yes of the user was for one call, and another call has used it. Look at what that one did before you call again.')
    },
  }
}
