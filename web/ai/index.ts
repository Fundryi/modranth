import { openBridge, type Bridge } from './bridge.ts'

export interface AiSpec {
  win: Window
  facts: unknown
  versions: { modranth: string; app: string; os: string }
}

export function startAi({ win, facts, versions }: AiSpec): Bridge | null {
  return openBridge(win, facts, {
    hello: async () => versions,
  })
}
