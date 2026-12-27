import { quoted, Refusal, type Args, type AskUser } from './api.ts'
import { ensureInTime } from './guards.ts'

export interface About {
  id: string | symbol
  name: string
}

export interface Consent {
  allow(about: About, args: Args): Promise<void>
  check(about: About): void
  isAllowed(id: string): boolean
  own(id: string): void
  end(): void
}

export const MODRANTH = Symbol('modranth')
export const NEW = Symbol('new')
const NO_LASTS_MS = 5 * 60 * 1000

export function createConsent(ask: AskUser, asks: () => boolean): Consent {
  const allowed = new Set<string | symbol>()
  const refused = new Map<string | symbol, number>()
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
  }
}
