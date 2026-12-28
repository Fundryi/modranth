export type Args = Record<string, unknown>

export type Hand = (args: Args) => Promise<unknown>

export interface Change {
  instance: string
  name: string
  count: number
}

export interface AiHelper {
  on: boolean
  problem: string
  program: string
  asks: boolean
  turn(on: boolean): Promise<boolean>
  setAsks(on: boolean): void
  changes(): Change[]
  putBack(instance: string): Promise<string[]>
  onChange(fn: () => void): () => void
}

export type Consent = 'yes' | 'no' | 'waiting'

export interface Once {
  action: 'deleteInstance' | 'signInMinecraft' | 'signInModrinth' | 'switchMinecraft' | 'switchModrinth' | 'signOutMinecraft' | 'signOutModrinth' | 'closeGame' | 'java' | 'hooks' | 'environment' | 'addFile' | 'exportSecrets'
  also?: Once['action'][]
  target: string
  name: string
  lines?: string[]
  isExpired?: boolean
}

export interface AskUser {
  (about: { id: string; name: string; once?: Once } | 'modranth' | 'new', said: (answer: 'yes' | 'no') => void, args: Args): Promise<Consent>
  end(): void
}

const LONGEST_NAME = 80

export const quoted = (name: string): string => {
  const plain = [...name.replace(/[\p{C}\s]+/gu, ' ').trim().replaceAll('"', "'")]
  return `"${plain.length > LONGEST_NAME ? `${plain.slice(0, LONGEST_NAME - 1).join('').replace(/\S*$/, '')}…` : plain.join('')}"`
}

export class Refusal extends Error {
  code: string

  constructor(code: string, text: string) {
    super(text)
    this.code = code
  }
}
