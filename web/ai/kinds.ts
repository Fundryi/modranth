import type { Once } from './api.ts'
import { kindStrings } from './ui/strings.ts'

export const KINDS = {
  play: 'everyday',
  content: 'everyday',
  files: 'everyday',
  instance: 'everyday',
  worlds: 'everyday',
  servers: 'everyday',
  new: 'everyday',
  export: 'everyday',
  folders: 'everyday',
  app: 'everyday',
  modranth: 'everyday',
  deleteInstance: 'risky',
  signIn: 'risky',
  switchAccount: 'risky',
  signOut: 'risky',
  closeGame: 'risky',
  java: 'risky',
  hooks: 'risky',
  environment: 'risky',
  sandbox: 'risky',
  addFile: 'risky',
  exportSecrets: 'risky',
  unpack: 'risky, never at first',
  collections: 'risky',
  skins: 'risky',
} as const

export type Kind = keyof typeof KINDS
export type Everyday = { [K in Kind]: (typeof KINDS)[K] extends 'everyday' ? K : never }[Kind]
export type Risky = Exclude<Kind, Everyday>

type KindTexts = Record<Kind | `${Kind}Text` | `${Kind}Always` | `${Kind}Button` | `${Everyday}Wants`, string>

const texts: KindTexts = kindStrings
const ACCOUNT_KINDS = { signInMinecraft: 'signIn', signInModrinth: 'signIn', switchMinecraft: 'switchAccount', switchModrinth: 'switchAccount', signOutMinecraft: 'signOut', signOutModrinth: 'signOut' } as const

export const ALL_KINDS = Object.keys(KINDS) as Kind[]
export const isKind = (id: string): id is Kind => Object.hasOwn(KINDS, id)
export const isOffAtFirst = (kind: Kind): boolean => KINDS[kind] === 'risky, never at first'
export const isEveryday = (kind: Kind): kind is Everyday => KINDS[kind] === 'everyday'
export const kindOf = (action: Once['action']): Risky => (action in ACCOUNT_KINDS ? ACCOUNT_KINDS[action as keyof typeof ACCOUNT_KINDS] : (action as Risky))
export const nameOfKind = (kind: Kind): string => texts[kind]
export const textOfKind = (kind: Kind): string => texts[`${kind}Text`]
export const alwaysOfKind = (kind: Kind): string => texts[`${kind}Always`]
export const buttonOfKind = (kind: Kind): string => texts[`${kind}Button`]
export const wantsOfKind = (kind: Everyday): string => texts[`${kind}Wants`]
