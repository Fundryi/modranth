import { isRecord } from '../loader/src/settings.ts'
import { Refusal, type Hand } from './api.ts'
import type { App } from './app.ts'
import { hiddenAlready } from './private.ts'

export interface Account {
  id: string
  name: string
  active: boolean
  expired: boolean
}

export function accountsIn(answer: unknown): Account[] {
  return (Array.isArray(answer) ? answer : [answer]).flatMap((one: unknown) => {
    if (!isRecord(one)) return []
    const { id, name } = isRecord(one.profile) ? one.profile : { id: one.user_id, name: one.user_id }
    if (typeof id !== 'string' || typeof name !== 'string') return []
    return [hiddenAlready({ id, name, active: one.active === true, expired: !(Date.parse(String(one.expires)) > Date.now()) }, 'id', 'name')]
  })
}

const notYet: Hand = async () => {
  throw new Refusal('NOT_READY', 'This version of Modranth cannot do this yet.')
}

export const accountHands = (_app: App): Record<string, Hand> => ({ accounts: notYet, signIn: notYet, switchAccount: notYet, signOut: notYet })
