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

export interface AskUser {
  (about: { id: string; name: string } | 'modranth' | 'new', said: (answer: 'yes' | 'no') => void, args: Args): Promise<Consent>
  end(): void
}

export class Refusal extends Error {
  code: string

  constructor(code: string, text: string) {
    super(text)
    this.code = code
  }
}
