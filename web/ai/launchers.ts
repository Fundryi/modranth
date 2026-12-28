import { Refusal, type Hand } from './api.ts'
import type { App } from './app.ts'

const notYet: Hand = async () => {
  throw new Refusal('NOT_READY', 'This version of Modranth cannot do this yet.')
}

export const launcherHands = (_app: App): Record<string, Hand> => ({ exportPack: notYet, importable: notYet, importInstance: notYet })
