import { quoted, Refusal, type Args, type AskUser, type Once } from './api.ts'
import { ensureInTime } from './guards.ts'
import { ALL_KINDS, isEveryday, isOffAtFirst, kindOf, nameOfKind, type Kind } from './kinds.ts'
import type { May } from './may.ts'

export interface About {
  id: string | symbol
  name: string
}

export interface Consent {
  allow(kinds: Kind[], about: About, args: Args, once?: Once | null): Promise<void>
  allowOnce(once: Once, args: Args): Promise<void>
  ensureMay(kinds: Kind[], args: Args): void
  ensureStillMay(args: Args): void
  whyNot(kind: Kind, args: Args): string | null
  isOff(kind: Kind): boolean
  check(kinds: Kind[], about: About): void
  isAllowed(id: string): boolean
  own(id: string): void
  follow(): void
  end(): void
}

export const MODRANTH = Symbol('modranth')
export const NEW = Symbol('new')
export const APP = Symbol('app')
const NAMED = Symbol('named')
const NO_LASTS_MS = 5 * 60 * 1000
const UNUSED_YES_LASTS_MS = 5 * 60 * 1000

export function createConsent(ask: AskUser, may: May): Consent {
  const allowed = new Set<string | symbol>()
  const refused = new Map<string | symbol, number>()
  const allowedOnce = new Map<string, number>()
  const lastAlways = new Map<Kind, number>()
  const askingNow = () => ALL_KINDS.filter((kind) => may.of(kind) === 'ask')
  let askedBefore = askingNow()

  const takeYes = (key: string) => {
    const given = allowedOnce.get(key) ?? -Infinity
    allowedOnce.delete(key)
    return Date.now() - given < UNUSED_YES_LASTS_MS
  }
  const isRefused = (id: string | symbol, kinds: Kind[]) => {
    const at = refused.get(id) ?? -Infinity
    return Date.now() - at < NO_LASTS_MS && kinds.some((kind) => at > (lastAlways.get(kind) ?? -Infinity))
  }
  const asking = (kinds: Kind[]) => kinds.filter((kind) => may.of(kind) === 'ask')
  const named = (args: Args) => (args as { [NAMED]?: Set<Kind> })[NAMED]
  const switchedOff = (kinds: Iterable<Kind>): string | null => {
    const off = [...kinds].filter((kind) => may.of(kind) === 'never')
    const fromStart = off.filter((kind) => isOffAtFirst(kind) && may.isUntouched(kind))
    const byUser = off.filter((kind) => !fromStart.includes(kind))
    const names = (all: Kind[]) => all.map((kind) => quoted(nameOfKind(kind))).join(' and ')
    if (byUser.length) return `The user has set ${names(byUser)} to "Never" for AI programs, in the settings of Modranth. Do not try another way, and do not ask him to change it unless he brings it up.`
    if (fromStart.length) return `${names(fromStart)} is switched off from the start, the user did not do that. If his task needs it, tell him once where he can allow it: in the Modrinth App on the page Modranth, "MCP server", "What an AI may do", "Risky things". Do not try another way.`
    return null
  }

  const check: Consent['check'] = (kinds, { id, name }) => {
    if (!allowed.has(id) && isRefused(id, asking(kinds))) throw new Refusal('REFUSED', `The user said no for ${quoted(name)}. Do not ask again unless the user tells you to.`)
  }
  const ensureMay: Consent['ensureMay'] = (kinds, args) => {
    const all = named(args) ?? new Set()
    for (const kind of kinds) all.add(kind)
    Object.assign(args, { [NAMED]: all })
    const why = switchedOff(kinds)
    if (why) throw new Refusal('REFUSED', why)
  }

  const askOnce = async (kinds: Kind[], once: Once, args: Args) => {
    const [action = once.action, ...also] = [once.action, ...(once.also ?? [])].filter((one) => may.of(kindOf(one)) === 'ask')
    const all = [...new Set([action, ...also].map(kindOf)), ...kinds]
    const key = `once:${JSON.stringify([action, also, kinds, once.target, once.lines ?? []])}`
    if (takeYes(key)) return true
    if (isRefused(key, all)) throw new Refusal('REFUSED', 'The user said no to exactly this. Do not ask again unless the user tells you to.')
    const answer = await ask({ id: key, name: once.name, once: { ...once, action, also } }, all, (said) => {
      if (said === 'yes') allowedOnce.set(key, Date.now())
      else refused.set(key, Date.now())
    }, args)
    if (answer === 'changed') return false
    if (answer === 'no') throw new Refusal('REFUSED', 'The user said no to this.')
    if (answer === 'waiting') throw new Refusal('WAITING_FOR_USER', 'The Modrinth App asks the user about exactly this. Tell the user to answer there, then make the same call again.')
    ensureInTime(args)
    if (!takeYes(key)) throw new Refusal('NOT_READY', 'The yes of the user was for one call, and another call has used it. Look at what that one did before you call again.')
    return true
  }

  const askFor = async (kinds: Kind[], { id, name }: About, args: Args) => {
    const answer = await ask(id === MODRANTH ? 'modranth' : id === NEW ? 'new' : id === APP ? 'app' : { id: `instance:${String(id)}`, name }, kinds, (said) => {
      if (said === 'yes') allowed.add(id)
      else refused.set(id, Date.now())
    }, args)
    if (answer === 'no') throw new Refusal('REFUSED', `The user said no for ${quoted(name)}.`)
    if (answer === 'waiting') throw new Refusal('WAITING_FOR_USER', `The Modrinth App asks the user whether an AI may do this in ${quoted(name)}. Tell the user to answer there, then call again.`)
    return answer === 'yes'
  }

  const allow: Consent['allow'] = async (kinds, about, args, once = null) => {
    const actions = once ? [once.action, ...(once.also ?? [])] : []
    for (let isDone = false; !isDone; ) {
      ensureInTime(args)
      ensureMay([...kinds, ...actions.map(kindOf)], args)
      const everyday = allowed.has(about.id) ? [] : asking(kinds)
      check(everyday, about)
      if (once && asking(actions.map(kindOf)).length) isDone = await askOnce(everyday, once, args)
      else isDone = !everyday.length || (await askFor(everyday, about, args))
    }
  }

  return {
    allow,
    allowOnce: (once, args) => allow([], { id: '', name: once.name }, args, once),
    ensureMay,
    ensureStillMay(args) {
      const kinds = named(args)
      if (!kinds?.size) throw new Refusal('APP_ERROR', 'It is not known what kind of change this is, so it was not made.')
      const why = switchedOff(kinds)
      if (why) throw new Refusal('NOT_READY', `This was stopped. ${why}`)
    },
    whyNot: (kind, args) => switchedOff([kind]) ?? (named(args)?.has(kind) ? null : 'This came up only now, so nobody was asked about it. Call this again.'),
    isOff: (kind) => may.of(kind) === 'never',
    check,
    isAllowed: (id) => allowed.has(id),
    own(id) {
      allowed.add(id)
    },
    follow() {
      const now = askingNow()
      if (now.some((kind) => isEveryday(kind) && !askedBefore.includes(kind))) allowed.clear()
      askedBefore = now
      for (const kind of ALL_KINDS) if (may.of(kind) === 'always') lastAlways.set(kind, Date.now())
      ask.follow()
    },
    end() {
      allowed.clear()
      allowedOnce.clear()
      ask.end()
    },
  }
}
