import { Refusal, type Args, type AskUser } from './api.ts'
import { ensureInTime } from './guards.ts'

export interface Consent {
  allow(about: { id: string; name: string }, args?: Args): Promise<void>
  check(about: { id: string; name: string }): void
  isAllowed(id: string): boolean
  own(id: string): void
}

export const MODRANTH = 'about:modranth'
export const NEW = 'about:new'
const ABOUT = { [MODRANTH]: 'modranth', [NEW]: 'new' } as const
const NO_LASTS_MS = 5 * 60 * 1000

export function createConsent(ask: AskUser, asks: () => boolean): Consent {
  const allowed = new Set<string>()
  const refused = new Map<string, number>()
  const check: Consent['check'] = ({ id, name }) => {
    if (!asks() || allowed.has(id)) return
    if (Date.now() - (refused.get(id) ?? -Infinity) < NO_LASTS_MS) throw new Refusal('REFUSED', `The user said no for "${name}". Do not ask again unless the user tells you to.`)
  }
  return {
    check,
    isAllowed: (id) => allowed.has(id),
    own(id) {
      allowed.add(id)
    },
    async allow({ id, name }, args = {}) {
      ensureInTime(args)
      check({ id, name })
      if (!asks() || allowed.has(id)) return
      const answer = await ask(id === MODRANTH || id === NEW ? ABOUT[id] : { id: `instance:${id}`, name }, (said) => {
        if (said === 'yes') allowed.add(id)
        else refused.set(id, Date.now())
      }, args)
      if (answer === 'no') throw new Refusal('REFUSED', `The user said no for "${name}".`)
      if (answer === 'waiting') throw new Refusal('WAITING_FOR_USER', `The Modrinth App asks the user whether an AI may do this in "${name}". Tell the user to answer there, then call again.`)
    },
  }
}
