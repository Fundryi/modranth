import type { ReadyApi } from '../../loader/src/api.ts'
import { optionKey } from '../../loader/src/settings.ts'

export interface Account {
  id: string
  name: string
  active: boolean
  isOffline: boolean
  isExpired: boolean
}

interface Credentials {
  profile: { id: string; name: string }
  active: boolean
  expires: string
}

export const ACCOUNT_COMMANDS = { list: 'plugin:auth|get_users', use: 'plugin:auth|set_default_user' }
const CHOICES = optionKey('instance-account', 'kept.accounts')

export const isOfflineId = (id: string) => id.replaceAll('-', '')[12] === '3'

export function accountsIn(answer: unknown): Account[] {
  return (answer as Credentials[])
    .map(({ profile: { id, name }, active, expires }) => ({ id, name, active, isOffline: isOfflineId(id), isExpired: !(Date.parse(expires) > Date.now()) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function accountsOf(api: ReadyApi, args: Record<string, unknown> = {}): Promise<Account[]> {
  return accountsIn(await api.appCommand(ACCOUNT_COMMANDS.list, args))
}

function choices(): Record<string, string> {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(CHOICES) ?? '{}')
    return all && typeof all === 'object' ? (all as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export const accountFor = (instance: string): string | null => choices()[instance] ?? null

export function setAccountFor(instance: string, account: string | null): void {
  const all = Object.entries(choices()).filter(([id]) => id !== instance)
  localStorage.setItem(CHOICES, JSON.stringify(Object.fromEntries(account ? [...all, [instance, account]] : all)))
}
